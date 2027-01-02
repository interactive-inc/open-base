import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { HTTPException } from "hono/http-exception"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { workingTimeNoticeInputSchema } from "@/api/http/attendance/working-time-notice-input"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ReadShiftMonthTotals } from "@open-base/core/attendance/shift/interface/queries/read-shift-month-totals"
import { WorkingTimeNoticeRepository } from "@open-base/core/attendance/shift/infrastructure/repositories/working-time-notice.repository"
import { RecordWorkingTimeNotice } from "@open-base/core/attendance/shift/application/record-working-time-notice"

const querySchema = catalogQuerySchema
  .safeExtend({
    employee_id: workingTimeNoticeInputSchema.shape.employee_id.optional(),
    month: workingTimeNoticeInputSchema.shape.month.optional(),
    search: z.never().optional(),
    self: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
  })
  .refine((q) => !q.self || (!q.employee_id && !q.history))

// @authorization permission - 在籍、組織管理、全員の勤務実績の参照を求める。本人の時間数だけは在籍と勤務実績の参照で許可し、面接や診断の情報を含めない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = query.self
      ? await c.var.requireEmployedActor("shift:read")
      : await c.var.requireEmployedActor("org:manage", "shift:read", "shift:read:all")
    const notices = new WorkingTimeNoticeRepository(withRevisionAccess(c, actor))
    const rows = await notices.list({
      ...query,
      employee_id: query.self ? actor.employeeId : query.employee_id,
    })
    const data = query.self
      ? rows.map((row) => ({
          id: row.id,
          revision: row.revision,
          month: row.month,
          status: row.status,
          health_excess_ms: row.calculation.health_excess_ms,
          worked_ms: row.calculation.worked_ms,
          calculated_at: row.calculation.calculated_at,
        }))
      : rows.map((row) => ({
          ...row,
          next:
            row.status === "voided"
              ? null
              : !row.employee_notice
                ? "notify_employee"
                : row.employee_notice.outcome === "unknown"
                  ? "check_delivery"
                  : row.employee_notice.outcome === "failed"
                    ? "retry_or_use_alternative"
                    : row.physician_provision
                      ? null
                      : "check_physician_provision",
        }))
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、組織管理、全員の勤務実績の参照と勤務の変更を求め、締めた実績だけから再計算する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", workingTimeNoticeInputSchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "org:manage",
      "shift:read",
      "shift:read:all",
      "shift:write",
    )
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const command = c.req.valid("json")
    const context = withRevisionAccess(c, actor)
    const today = c.var.businessDateOf(actor.now.toISOString())
    const range = { employeeId: command.employee_id, from: command.month, to: command.month }
    const shifts = new ReadShiftMonthTotals(context)
    const [rows] = await context.env.DB.batch([shifts.prepare(range), ...actor.guards])
    const total = shifts.read(rows?.results, today, range)[0]
    const actual = total?.health_complete ? total : null
    const company = new ReadCompanyResources(context)
    const at = {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      effectiveOn: CalendarDateValue.restore(today),
      includeEnded: true,
    }
    const employees = await company.findMany({
      ...at,
      types: ["employee"],
      ids: [command.employee_id],
    })
    if (!employees.ok) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const employee = employees.resources[0]
    let person = null
    if (employee && typeof employee.attributes.personId === "string") {
      const people = await company.findMany({
        ...at,
        types: ["person"],
        ids: [employee.attributes.personId],
        organizationRevision: employees.organizationRevision,
      })
      if (!people.ok) {
        throw new HTTPException(503, { message: "employee_directory_unavailable" })
      }
      const name = people.resources[0]
      if (name) {
        person = {
          employee_revision: employee.revision,
          person_id: name.id,
          person_revision: name.revision,
          organization_revision: employees.organizationRevision,
        }
      }
    }
    const notices = new WorkingTimeNoticeRepository(context)
    const recordWorkingTimeNotice = new RecordWorkingTimeNotice(context, { notices })
    const result = await recordWorkingTimeNotice.execute({
      ...command,
      person,
      actual,
      today,
      key: key.data,
      now: actor.now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
