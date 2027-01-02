import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { LeaveGrantRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave-grant.repository"
import { RecordLeave } from "@open-base/core/attendance/leave/application/record-leave"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { leaveInputSchema } from "@/api/http/attendance/leave-input"
import { LeaveRepository } from "@open-base/core/attendance/leave/infrastructure/repositories/leave.repository"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"

const querySchema = catalogQuerySchema.safeExtend({
  employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .optional(),
  register: z.enum(["true", "false"]).optional(),
})

// @authorization permission - 本人にだけ原文を返し、他の従業員の照合には在籍、組織管理と休暇の参照・変更を求める
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor =
      query.employee_id && query.employee_id !== c.var.session?.employeeId
        ? await c.var.requireEmployedActor("org:manage", "leave:read", "leave:write")
        : await c.var.requireEmployedActor("leave:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new LeaveRepository(context)
    const data =
      query.employee_id || query.register === "true"
        ? await repository.register(query, query.employee_id ?? actor.employeeId)
        : await repository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と休暇台帳の参照・変更を求め、退職者分には組織管理と対象者の雇用を照合する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", leaveInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = command.retired_employee_id
      ? await c.var.requireEmployedActor("org:manage", "leave:read", "leave:write")
      : await c.var.requireEmployedActor("leave:write", "leave:read")
    const zone = c.env.COMPANY_TIME_ZONE
    if (!zone) {
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    }
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const repository = new LeaveRepository(context)
    let retirement
    if (command.retired_employee_id) {
      const id = WorkforceIdValue.restore("employee", command.retired_employee_id)
      const directory = new CompanyEmployeeDirectory(context)
      const first = CalendarDateValue.restore(c.var.businessDateOf(command.starts_at))
      const last = CalendarDateValue.restore(
        c.var.businessDateOf(new Date(Date.parse(command.ends_at) - 1).toISOString()),
      )
      const [today, start, end] = await Promise.all([
        directory.findById(id),
        directory.findById(id, first),
        directory.findById(id, last),
      ])
      if (today instanceof Error || start instanceof Error || end instanceof Error) {
        throw new HTTPException(503, { message: "employee_directory_unavailable" })
      }
      if (
        today?.employment?.status !== "TERMINATED" ||
        id === actor.employeeId ||
        start?.employment?.status !== "ACTIVE" ||
        end?.employment?.status !== "ACTIVE" ||
        start.employment.id !== end.employment.id
      ) {
        throw new HTTPException(403, { message: "leave_retired_employee_required" })
      }
      retirement = {
        employment_id: start.employment.id,
        terminated_employment_id: today.employment.id,
        verified_on: c.var.businessDateOf(actor.now.toISOString()),
      }
    }
    const grants = new LeaveGrantRepository(context)
    const recordLeave = new RecordLeave(context, {
      leaveRepository: repository,
      grants,
    })
    const result = await recordLeave.execute({
      ...command,
      key: key.data,
      employeeId: command.retired_employee_id ?? actor.employeeId,
      retirement,
      now: actor.now,
      zone: zone,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
