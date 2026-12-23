import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import { accidentReportInputSchema } from "@/api/http/safety/accident-report-input"
import { RecordAccidentReport } from "@open-base/core/safety/accident/application/record-accident-report"
import { AccidentReportRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident-report.repository"

/** 記録の識別子と災害で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    accident_id: z.uuid().lowercase().optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と労働災害の記録の参照権限を検査し、報告を出した記録を返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("accident:read")
    const context = withRevisionAccess(c, actor)
    const accidentReportRepository = new AccidentReportRepository(context)
    const query = c.req.valid("query")
    const data = await accidentReportRepository.list({
      id: query.id,
      accidentId: query.accident_id,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と労働災害の記録の変更権限を検査し、取り消していない災害を指す、報告を出した記録の版を足す。報告そのものは出さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", accidentReportInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("accident:write", "accident:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const accidentRepository = new AccidentRepository(context)
    const accidentReportRepository = new AccidentReportRepository(context)
    const recordAccidentReport = new RecordAccidentReport(context, {
      accidentsRepository: accidentRepository,
      reportsRepository: accidentReportRepository,
    })
    const result = await recordAccidentReport.execute({
      ...command,
      key: key.data,
      context: { today },
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
