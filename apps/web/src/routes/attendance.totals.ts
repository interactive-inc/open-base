import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadShiftMonthTotals } from "@open-base/core/attendance/shift/interface/queries/read-shift-month-totals"
import { ReadOvertimeMonthTotals } from "@open-base/core/attendance/schedule/interface/queries/read-overtime-month-totals"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"

const monthSchema = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5)) -
  Number(from.slice(5))

const querySchema = z
  .strictObject({
    from: monthSchema,
    to: monthSchema,
    employee_id: z.uuid().lowercase().optional(),
    offset: z.coerce.number().int().min(0).default(0),
    // ページごとに期間の全部を集計し直すので、台帳の一覧より多くを一度に返す。
    limit: z.coerce.number().int().min(1).max(500).default(50),
  })
  .refine(({ from, to }) => from <= to && monthsBetween(from, to) < 12)

// @authorization permission - 在籍と、勤務実績と勤務予定の参照権限と、それぞれの全員を読む権限のすべてを検査し、従業員と月ごとの合計だけを返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = await c.var.requireEmployedActor(
      "shift:read:all",
      "shift:read",
      "schedule:read:all",
      "schedule:read",
    )
    const context = withRevisionAccess(c, actor)
    const range = { from: query.from, to: query.to, employeeId: query.employee_id }
    const [shifts, overtimes] = await Promise.all([
      new ReadShiftMonthTotals(context).execute({
        ...range,
        today: c.var.businessDateOf(actor.now.toISOString()),
      }),
      new ReadOvertimeMonthTotals(context).execute(range),
    ])

    // 勤務だけの月と、時間外の申請だけの月があるので、無いほうは0にして一行にまとめる。
    const totals = new Map(
      [...shifts, ...overtimes].map(({ employee_id, month }) => [
        `${employee_id}:${month}`,
        {
          employee_id,
          month,
          days: 0,
          worked_ms: 0,
          over_ms: 0,
          unclosed_count: 0,
          missing_count: 0,
          overtime_approved_ms: 0,
          overtime_waiting_count: 0,
        },
      ]),
    )
    for (const row of [...shifts, ...overtimes]) {
      Object.assign(totals.get(`${row.employee_id}:${row.month}`)!, row)
    }

    const page = [...totals]
      .map(([id, total]) => ({ id, ...total }))
      .sort((a, b) => b.month.localeCompare(a.month) || a.employee_id.localeCompare(b.employee_id))
      .slice(query.offset, query.offset + query.limit)
    const employees = await new CompanyEmployeeDirectory(context).findForEmployeeIds(
      page.map((row) => WorkforceIdValue.restore("employee", row.employee_id)),
    )
    if (employees instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const employeeById = new Map(employees.map((employee) => [String(employee.id), employee]))

    // 合計は版を持たないので、開示の記録には従業員と月を、版を0として残す。
    await actor.disclose(
      "attendance_total",
      page.map(({ id }) => ({ id, revision: 0 })),
    )
    return c.json({
      data: page.map(({ id, employee_id, ...total }) => ({
        id,
        employee_id,
        employee_code: employeeById.get(employee_id)?.employeeCode ?? null,
        employee_name: employeeById.get(employee_id)?.officialName ?? null,
        organization_unit_name:
          employeeById.get(employee_id)?.primaryAssignment?.organizationUnitName ?? null,
        ...total,
      })),
      next_offset: page.length === query.limit ? query.offset + query.limit : null,
    })
  },
)
