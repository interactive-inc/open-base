import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import type { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"
import { TargetVisibilityService } from "@open-base/core/commerce/target/domain/services/target-visibility.service"

type Deps = Readonly<{
  targetRepository: TargetRepository
  targetProbabilityRepository: TargetProbabilityRepository
  targetSalesAdapter: TargetSalesAdapter
}>

type Props = Readonly<{
  targetId: string
  /** 読むだけか、管理できる人の操作か。 */
  access: "view" | "manage"
  /** 読む人の従業員。 */
  employeeId: string
  /** 商談と受注を読む時刻と、その会社の日付。 */
  asOf: string
  asOfDate: string
  timeZone: string
  /** 商談と受注を読む権限があるか。 */
  canReadSales: boolean
}>

/**
 * 目標の最新の版、同じ期間の確度の最新の版、期間の商談と受注から見通しを組み立てる。閲覧できない目標は、無い目標と
 * 区別しない。会社全体でない目標と確度の無い期間は、商談と受注を読む前に拒否する。
 */
export class BuildTargetOutlook {
  constructor(private readonly deps: Deps) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const target = await this.deps.targetRepository.latest(props.targetId)

    if (!target || !new TargetVisibilityService().canViewTarget(target.record, props.employeeId)) {
      return new NotFoundError("target_not_found")
    }

    if (target.record.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (
      props.access === "manage" &&
      !new TargetVisibilityService().canManageTarget(target.record, props.employeeId)
    ) {
      return new ConflictError("target_manager_required")
    }

    if (target.record.scope.kind !== "company") {
      return new ConflictError("target_outlook_unattributed")
    }

    const period = { starts_on: target.record.starts_on, ends_on: target.record.ends_on }
    const probability = await this.deps.targetProbabilityRepository.forPeriod(period)

    if (!probability) {
      return new ConflictError("target_probability_unavailable")
    }

    if (!props.canReadSales) {
      return new ForbiddenError("sales_reference_forbidden")
    }

    const sales = await this.deps.targetSalesAdapter.execute({
      startsOn: period.starts_on,
      endsOn: period.ends_on,
      timeZone: props.timeZone,
    })

    if (sales.truncated) {
      return new ConflictError("target_outlook_too_large")
    }

    const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
      target,
      probability,
      asOf: props.asOf,
      asOfDate: props.asOfDate,
      opportunities: sales.opportunities,
      orderedOpportunityIds: sales.orderedOpportunityIds,
      orders: sales.orders,
    })

    if (outlook instanceof ApplicationError) {
      return outlook
    }

    return { target, probability, outlook }
  }
}
