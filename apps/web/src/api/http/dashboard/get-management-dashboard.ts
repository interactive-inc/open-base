import { ReadCanonicalOrganizationState } from "@open-base/core/company/organization/interface/queries/read-canonical-organization-state"
import { ReadEmploymentMovements } from "@open-base/core/company/personnel/interface/queries/read-employment-movements"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { UnexpectedError } from "@open-base/core/lib/errors"
import type { ApplicationError } from "@open-base/core/lib/errors"
import type { AppManagementDashboard } from "@/api/http/company/response-schemas"
import { CountPendingSystemCasesAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/count-pending-system-cases.adapter"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

/**
 * 経営ダッシュボードの横断集計。予測・計算は持たず、在籍・入退社・申請の件数を数えるだけ。
 * 勤怠、休暇、経費、評価、目標は集計しないため、応答の形を保って0か空を返す。
 * 基準時刻は c.env.NOW(テスト固定)か実時計。
 */
export class GetManagementDashboard {
  constructor(
    private readonly c: Context & { readonly var: Pick<Variables, "companyBusinessDate"> },
  ) {}

  async run(): Promise<AppManagementDashboard | ApplicationError> {
    const nowIso = this.c.env.NOW ?? new Date().toISOString()

    const businessDate = this.c.var.companyBusinessDate.resolve({
      now: nowIso,
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (businessDate instanceof Error) {
      return new UnexpectedError("failed to resolve company business date", { cause: businessDate })
    }

    // 入退社は、会社の今日を含む直近30日を数える。
    const since = new Date(Date.parse(`${businessDate}T00:00:00.000Z`) - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)

    try {
      const pendingCases = new CountPendingSystemCasesAdapter(this.c)
      const pendingApplicationCount = await pendingCases.countPendingSystemCases()

      if (pendingApplicationCount instanceof Error) {
        return new UnexpectedError("failed to aggregate management dashboard", {
          cause: pendingApplicationCount,
        })
      }

      const companySnapshot = await new ReadCanonicalOrganizationState(this.c).execute()

      if (companySnapshot instanceof Error) {
        return new UnexpectedError("failed to aggregate management dashboard", {
          cause: companySnapshot,
        })
      }

      const movements = await new ReadEmploymentMovements(this.c).execute({
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        organizationRevision: companySnapshot.companyRevision,
        from: since,
        through: businessDate,
      })

      if (movements instanceof Error) {
        return new UnexpectedError("failed to aggregate confirmed employment movements", {
          cause: movements,
        })
      }

      const activeStates = companySnapshot.employees.filter((state) => state.status === "ACTIVE")

      const unitById = new Map(
        companySnapshot.organization.units.map((unit) => [unit.organizationUnitId, unit]),
      )

      const headcountByUnitName = new Map<string, number>()

      for (const state of activeStates) {
        if (state.primaryAssignment === null) {
          continue
        }

        const unit = unitById.get(state.primaryAssignment.organizationUnitId)

        if (unit === undefined) {
          continue
        }

        headcountByUnitName.set(
          unit.officialName,
          (headcountByUnitName.get(unit.officialName) ?? 0) + 1,
        )
      }

      return {
        employee_count: activeStates.length,
        department_headcounts: [...headcountByUnitName]
          .map(([department_name, headcount]) => ({ department_name, headcount }))
          .toSorted((left, right) => right.headcount - left.headcount),
        recent_join_count: movements.joinCount,
        recent_retire_count: movements.retireCount,
        attendance_record_count: 0,
        leave_request_count: 0,
        leave_pending_count: 0,
        expense_count: 0,
        expense_pending_count: 0,
        open_review_cycle_count: 0,
        pending_application_count: pendingApplicationCount,
        goal_done_rates: [],
      }
    } catch (error) {
      return new UnexpectedError("failed to aggregate management dashboard", { cause: error })
    }
  }
}
