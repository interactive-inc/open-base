import { SystemCaseTrendPeriodValue } from "@open-base/core/approval/workflow/domain/values/system-case-trend-period.value"
import { ReadCanonicalOrganizationState } from "@open-base/core/company/organization/interface/queries/read-canonical-organization-state"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CountPendingSystemCasesAdapter } from "@open-base/core/approval/workflow/infrastructure/adapters/count-pending-system-cases.adapter"
import { ListSystemCaseMonthlyCountsAdapter } from "@open-base/core/approval/workflow/infrastructure/adapters/list-system-case-monthly-counts.adapter"

/**
 * System・Companyの集計を製品dashboard responseへ合成する。
 * 目標とアンケートは集計しないため、応答の形を保って0を返す。
 */
export async function readDashboard(context: Context, now: string) {
  const period = new SystemCaseTrendPeriodValue({ now: new Date(now) })
  const monthLabels = period.labels
  const firstMonth = monthLabels[0]
  if (firstMonth === undefined) {
    return new Error("dashboard month window is empty")
  }
  const windowStartDate = period.start

  const pendingCases = new CountPendingSystemCasesAdapter(context)
  const monthlyCases = new ListSystemCaseMonthlyCountsAdapter(context)
  const [pendingApplicationCount, applicationTrendRows, companySnapshot] = await Promise.all([
    pendingCases.countPendingSystemCases(),
    monthlyCases.listSystemCaseMonthlyCounts(windowStartDate),
    new ReadCanonicalOrganizationState(context).execute(),
  ])
  if (pendingApplicationCount instanceof Error) {
    return pendingApplicationCount
  }
  if (applicationTrendRows instanceof Error) {
    return applicationTrendRows
  }
  if (companySnapshot instanceof Error) {
    return companySnapshot
  }
  const unitById = new Map(companySnapshot.units.map((unit) => [unit.organizationUnitId, unit]))
  const departmentCounts = new Map<string, number>()
  const activeStates = companySnapshot.employees.filter((state) => state.status === "ACTIVE")
  for (const state of activeStates) {
    const name =
      state.primaryAssignment === null
        ? "未所属"
        : (unitById.get(state.primaryAssignment.organizationUnitId)?.officialName ?? "未所属")
    departmentCounts.set(name, (departmentCounts.get(name) ?? 0) + 1)
  }
  const trendByMonth = new Map(applicationTrendRows.map((row) => [row.month, row.total]))

  return {
    employee_count: activeStates.length,
    open_goal_count: 0,
    pending_application_count: pendingApplicationCount,
    open_survey_count: 0,
    department_breakdown: [...departmentCounts].map(([dept_name, count]) => ({
      dept_name,
      count,
    })),
    goal_status_summary: { draft: 0, in_progress: 0, completed: 0 },
    goal_completion_rate: 0,
    application_trend: monthLabels.map((month) => ({
      month,
      count: trendByMonth.get(month) ?? 0,
    })),
  }
}
