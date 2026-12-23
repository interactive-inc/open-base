import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQueryShape } from "@/api/http/catalog-query.schema"
import { AccidentReportDue } from "@open-base/core/safety/accident/lib/reporting/accident-report-due"
import { accidentInputSchema } from "@/api/http/safety/accident-input"
import { RecordAccident } from "@open-base/core/safety/accident/application/record-accident"
import { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"

/** 記録の識別子と従業員で絞る。本文では検索しない。 */
const querySchema = z
  .strictObject({
    id: catalogQueryShape.id,
    employee_id: z.uuid().lowercase().optional(),
    history: catalogQueryShape.history,
    offset: catalogQueryShape.offset,
    limit: catalogQueryShape.limit,
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と労働災害の記録の参照権限を検査し、報告の出し方の目安を添えて返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("accident:read")
    const context = withRevisionAccess(c, actor)
    const accidentRepository = new AccidentRepository(context)
    const query = c.req.valid("query")
    const rows = await accidentRepository.list({
      id: query.id,
      employeeId: query.employee_id,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    const data = rows.map((row) => ({
      ...row,
      /** 記録した結果と日数から示す、報告の出し方の目安。出すかは事業者が決める。 */
      report_due: AccidentReportDue.accidentReportDueOf(row),
    }))
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と労働災害の記録の変更権限を検査し、被災した従業員が名簿にいることを確かめて版を足す。退職した人の記録も残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", accidentInputSchema),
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
    const recordAccident = new RecordAccident(context, {
      accidentsRepository: accidentRepository,
    })
    const result = await recordAccident.execute({
      ...command,
      key: key.data,
      today,
      isEmployeeRegistered: await c.var.employees.exists(command.employee_id),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
