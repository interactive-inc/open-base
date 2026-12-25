import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { CalculateTargetOutlookService } from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"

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
 * 目標の最新の版と、期間の商談と受注から見通しを組み立てる。閲覧できない目標は、無い目標と区別しない。会社全体でない
 * 目標は、商談と受注を読む前に拒否する。
 */
export class TargetOutlookAdapter {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const target = await new TargetRepository(this.c).latest(props.targetId)

    if (!target || !target.isVisibleTo(props.employeeId)) {
      return new NotFoundError("target_not_found")
    }

    if (target.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (props.access === "manage" && !target.isManagedBy(props.employeeId)) {
      return new ConflictError("target_manager_required")
    }

    if (target.version.scope.kind !== "company") {
      return new ConflictError("target_outlook_unattributed")
    }

    if (!props.canReadSales) {
      return new ForbiddenError("sales_reference_forbidden")
    }

    const sales = await new TargetSalesAdapter(this.c).execute({
      startsOn: target.version.starts_on,
      endsOn: target.version.ends_on,
      timeZone: props.timeZone,
    })

    const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
      target,
      asOf: props.asOf,
      asOfDate: props.asOfDate,
      opportunities: sales.opportunities,
      orderedOpportunityIds: sales.orderedOpportunityIds,
      orders: sales.orders,
    })

    if (outlook instanceof ApplicationError) {
      return outlook
    }

    return { target, outlook }
  }
}
