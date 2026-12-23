import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordShift } from "@open-base/core/attendance/shift/application/record-shift"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { shiftInputSchema } from "@/api/http/attendance/shift-input"
import { ShiftRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/shift.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

// @authorization permission - 在籍と勤務実績台帳の参照権限を検査する
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("shift:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new ShiftRepository(context)
    const query = c.req.valid("query")
    const data = await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と勤務実績台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", shiftInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("shift:write", "shift:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new ShiftRepository(context)
    const recordShift = new RecordShift(context, {
      shiftRepository: repository,
    })
    const result = await recordShift.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.SHIFT_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.action === "apply" ? (command.application_number ?? null) : null,
        procedure: c.env.SHIFT_APPROVAL_PROCEDURE,
      }),
      employeeId: actor.employeeId,
      now: actor.now,
      zone: zone,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
