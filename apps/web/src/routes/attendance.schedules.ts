import { ReadScheduleCorrection } from "@open-base/core/attendance/schedule/interface/queries/read-schedule-correction"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordSchedule } from "@open-base/core/attendance/schedule/application/record-schedule"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { scheduleInputSchema } from "@/api/http/attendance/schedule-input"
import { ScheduleRepository } from "@open-base/core/attendance/schedule/infrastructure/repositories/schedule.repository"
import { attendanceRecordsQuerySchema } from "@/api/http/attendance/attendance-records-query"

// @authorization permission - 在籍と勤務予定台帳の参照権限を検査し、全員の記録は全員を読む権限も持つ人だけに、ほかの人には本人の記録だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", attendanceRecordsQuerySchema),
  async (c) => {
    const { employee_id: employeeId, ...query } = c.req.valid("query")
    const actor = await (query.everyone
      ? c.var.requireEmployedActor("schedule:read:all", "schedule:read")
      : c.var.requireEmployedActor("schedule:read"))
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new ScheduleRepository(context)
    const data = await repository.list({ ...query, employeeId })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と勤務予定台帳の変更権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", scheduleInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("schedule:write", "schedule:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    if (command.preview_correction) {
      const preview = await new ReadScheduleCorrection(context).execute({
        ...command,
        key: key.data,
        now: actor.now,
      })
      if (preview instanceof ApplicationError) {
        throw toHttpException(preview)
      }
      return c.json(preview)
    }
    const repository = new ScheduleRepository(context)
    const recordSchedule = new RecordSchedule(context, {
      scheduleRepository: repository,
    })
    const result = await recordSchedule.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.SCHEDULE_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: command.application_number ?? null,
        procedure: c.env.SCHEDULE_APPROVAL_PROCEDURE,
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
