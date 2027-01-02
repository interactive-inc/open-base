import { ReadOvertimeAgreementCoverage } from "@open-base/core/regulation/regulation/interface/queries/read-overtime-agreement-coverage"
import { chunksOf } from "@open-base/core/lib/utils"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { ReadAttendanceLeaves } from "@open-base/core/attendance/leave/interface/queries/read-attendance-leaves"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ReadShiftMonthTotals } from "@open-base/core/attendance/shift/interface/queries/read-shift-month-totals"
import { ReadOvertimeMonthTotals } from "@open-base/core/attendance/schedule/interface/queries/read-overtime-month-totals"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { attendanceTotalsQuerySchema } from "@/api/http/attendance/attendance-totals-query"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"

// @authorization permission - 在籍と、勤務実績と勤務予定の参照権限と、それぞれの全員を読む権限のすべてを検査し、従業員と月ごとの合計と根拠版を返す。休暇照合には組織管理と休暇の参照・変更、協定照合には規程の参照も求める
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", attendanceTotalsQuerySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = await c.var.requireEmployedActor(
      "shift:read:all",
      "shift:read",
      "schedule:read:all",
      "schedule:read",
      ...(query.include_leave ? ["org:manage", "leave:read", "leave:write"] : []),
    )
    if (query.include_leave) {
      requireReadableFeature(c, actor, { key: "leave", message: "attendance_leave_forbidden" })
    }
    const includeAgreement = query.include_agreement || query.agreement_id
    if (includeAgreement) {
      requireReadableFeature(c, actor, {
        key: "regulation",
        message: "attendance_agreement_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const range = {
      from: query.from,
      to: query.to,
      employeeId: query.employee_id,
      weekStart: query.week_start,
      holiday: query.statutory_holiday,
    }
    const shiftQuery = new ReadShiftMonthTotals(context)
    const scheduleQuery = new ReadOvertimeMonthTotals(context)
    const leaveQuery = query.include_leave ? new ReadAttendanceLeaves(context) : null
    const agreements = includeAgreement ? new ReadOvertimeAgreementCoverage(context) : null
    const [actual, planned, ...extra] = await context.env.DB.batch([
      shiftQuery.prepare(range),
      scheduleQuery.prepare(range),
      ...(leaveQuery ? [leaveQuery.prepare(range)] : []),
      ...(agreements ? [agreements.prepare({ ...range, agreementId: query.agreement_id })] : []),
      ...context.var.revisions.access.guards,
    ])
    const today = c.var.businessDateOf(actor.now.toISOString())
    const shifts = shiftQuery.read(actual?.results, today, range)
    const coveredBy = leaveQuery?.read(extra[0]?.results)
    const checkAgreement = agreements?.read(extra[leaveQuery ? 1 : 0]?.results)
    const schedules = scheduleQuery.read(planned?.results)
    const byShift = new Map(shifts.map((row) => [`${row.employee_id}:${row.month}`, row]))
    const bySchedule = new Map(schedules.map((row) => [`${row.employee_id}:${row.month}`, row]))
    const cursorMonth = query.cursor?.slice(-7)
    const cursorEmployee = query.cursor?.slice(0, -8)
    // 先頭の月が取消で消えても、最後に渡したキーの次から読む。
    const rows = Array.from(new Set([...byShift.keys(), ...bySchedule.keys()]), (id) => {
      const row = byShift.get(id) ?? bySchedule.get(id)!
      return { id, employee_id: row.employee_id, month: row.month }
    })
      .filter(
        ({ month, employee_id }) =>
          !cursorMonth ||
          month < cursorMonth ||
          (month === cursorMonth && employee_id > cursorEmployee!),
      )
      .sort(
        (a, b) =>
          b.month.localeCompare(a.month) ||
          (a.employee_id < b.employee_id ? -1 : a.employee_id > b.employee_id ? 1 : 0),
      )
    const offset = query.offset ?? 0
    const limit = query.limit ?? 50
    const page = rows.slice(offset, offset + limit)
    const employees = await new CompanyEmployeeDirectory(context).findForEmployeeIds(
      page.map((row) => WorkforceIdValue.restore("employee", row.employee_id)),
    )
    if (employees instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const employeeById = new Map(employees.map((employee) => [String(employee.id), employee]))

    const data = page.map(({ id, employee_id, month }) => {
      const actualMonth = byShift.get(id)
      const plans = bySchedule.get(id)
      const recorded = new Set(actualMonth?.shifts.map((shift) => shift.business_date))
      const missingDates = new Set<string>()
      const coveredSchedules = []
      for (const item of plans?.schedules ?? []) {
        if (
          item.status !== "planned" ||
          item.business_date >= today ||
          recorded.has(item.business_date)
        ) {
          continue
        }
        const coverage = coveredBy?.(employee_id, item.starts_at, item.ends_at)
        if (coverage?.length) {
          coveredSchedules.push({ schedule_id: item.id, leaves: coverage })
        } else {
          missingDates.add(item.business_date)
        }
      }
      return {
        id,
        employee_id,
        month,
        employee_code: employeeById.get(employee_id)?.employeeCode ?? null,
        employee_name: employeeById.get(employee_id)?.officialName ?? null,
        organization_unit_name:
          employeeById.get(employee_id)?.primaryAssignment?.organizationUnitName ?? null,
        standard_week: actualMonth?.standard_week ?? null,
        calendar_days: actualMonth?.calendar_days ?? null,
        ...shiftQuery.assessHealth(actualMonth, missingDates.size),
        ...(checkAgreement
          ? {
              agreement_coverage: [
                ...new Set([
                  ...recorded,
                  ...(plans?.schedules.map((plan) => plan.business_date) ?? []),
                ]),
              ]
                .sort()
                .map((day) => checkAgreement(employee_id, day)),
            }
          : {}),
        leave_coverage: coveredBy ? coveredSchedules : null,
        days: actualMonth?.days ?? 0,
        worked_ms: actualMonth?.worked_ms ?? 0,
        over_ms: actualMonth?.over_ms ?? 0,
        unclosed_count: actualMonth?.unclosed_count ?? 0,
        missing_count: (actualMonth?.missing_count ?? 0) + missingDates.size,
        missing_dates: [...missingDates],
        overlap_count: actualMonth?.overlap_count ?? 0,
        close_waiting_count: actualMonth?.close_waiting_count ?? 0,
        correction_waiting_count: actualMonth?.correction_waiting_count ?? 0,
        void_waiting_count: actualMonth?.void_waiting_count ?? 0,
        overtime_approved_ms: plans?.overtime_approved_ms ?? 0,
        overtime_waiting_count: plans?.overtime_waiting_count ?? 0,
        shifts: actualMonth?.shifts ?? [],
        schedules:
          plans?.schedules.map(({ id, revision, status, business_date }) => ({
            id,
            revision,
            status,
            business_date,
          })) ?? [],
      }
    })
    const records = data.flatMap((row) => [
      ...row.shifts
        .flatMap((shift) => [shift, ...(shift.blocked_by ? [shift.blocked_by] : [])])
        .concat(row.standard_week?.previous_shifts ?? [])
        .map(({ id, revision }) => ({ id: `${row.id}:shift:${id}`, revision })),
      ...row.schedules.map(({ id, revision }) => ({ id: `${row.id}:schedule:${id}`, revision })),
      ...(row.agreement_coverage ?? []).flatMap((day) =>
        day.candidates.map((candidate) => ({
          id: `${row.id}:regulation:${candidate.regulation_id}`,
          revision: candidate.revision,
        })),
      ),
      ...(row.leave_coverage ?? []).flatMap((plan) =>
        plan.leaves.map(({ id, revision }) => ({ id: `${row.id}:leave:${id}`, revision })),
      ),
    ])
    // 移行IDがすべてJSONでエスケープされても、監査の一行をD1の上限内に収める。
    if (records.length === 0) {
      await actor.disclose("attendance_total", [])
    }
    for (const chunk of chunksOf(records, 1000)) {
      await actor.disclose("attendance_total", chunk)
    }
    return c.json({
      data,
      as_of: actor.now.toISOString(),
      next_offset: !query.cursor && page.length === limit ? offset + limit : null,
      next_cursor: rows.length > offset + page.length ? page.at(-1)!.id : null,
    })
  },
)
