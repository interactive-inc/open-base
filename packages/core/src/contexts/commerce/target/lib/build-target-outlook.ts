import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import {
  type OutlookOpportunity,
  type OutlookOrder,
  CalculateTargetOutlookService,
} from "@open-base/core/commerce/target/domain/services/calculate-target-outlook.service"
import { TargetVisibilityService } from "@open-base/core/commerce/target/domain/services/target-visibility.service"

/** 合成側が商談と受注の公開操作から読む、期間の見込みと実績の元。 */
export type TargetSalesFacts<Effect extends object> = Readonly<{
  opportunities: readonly OutlookOpportunity[]
  orderedOpportunityIds: ReadonlySet<string>
  orders: readonly OutlookOrder[]
  /** 読める件数の上限を超えたか。超えたら見通しを出さない。 */
  truncated: boolean
  /** 読んだ後に商談か受注が変われば、保存のバッチを取り消す文。 */
  guards: readonly Effect[]
}>

/** 合成側が用意する。 */
export type TargetSalesSource<Effect extends object> = Readonly<{
  /** 読む人の従業員。 */
  employeeId: string
  /** 商談と受注を読む時刻と、その会社の日付。 */
  asOf: string
  asOfDate: string
  /** 期間の商談と受注を読む。参照の権限か機能が無ければ合成側が拒否する。 */
  readSales: (
    period: Readonly<{ starts_on: string; ends_on: string }>,
  ) => Promise<TargetSalesFacts<Effect>>
}>

type OutlookSources = Readonly<{
  targetRepository: TargetRepository
  targetProbabilityRepository: TargetProbabilityRepository
}>

/**
 * 目標の最新の版、同じ期間の確度の最新の版、期間の商談と受注から見通しを組み立てる。閲覧できない目標は、無い目標と
 * 区別しない。会社全体でない目標と確度の無い期間は、商談と受注を読む前に拒否する。
 */
export async function buildTargetOutlook<Effect extends object>(
  sources: OutlookSources & TargetSalesSource<Effect>,
  targetId: string,
  access: "view" | "manage",
) {
  const target = await sources.targetRepository.latest(targetId)
  if (!target || !new TargetVisibilityService().canViewTarget(target.record, sources.employeeId)) {
    return new NotFoundError("target_unavailable")
  }
  if (target.record.status !== "active") {
    return new ConflictError("target_cancelled")
  }
  if (
    access === "manage" &&
    !new TargetVisibilityService().canManageTarget(target.record, sources.employeeId)
  ) {
    return new ConflictError("target_manager_required")
  }
  if (target.record.scope.kind !== "company") {
    return new ConflictError("target_outlook_unattributed")
  }
  const period = { starts_on: target.record.starts_on, ends_on: target.record.ends_on }
  const probability = await sources.targetProbabilityRepository.forPeriod(period)
  if (!probability) {
    return new ConflictError("target_probability_unavailable")
  }
  const sales = await sources.readSales(period)
  if (sales.truncated) {
    return new ConflictError("target_outlook_too_large")
  }
  const outlook = new CalculateTargetOutlookService().calculateTargetOutlook({
    target,
    probability,
    asOf: sources.asOf,
    asOfDate: sources.asOfDate,
    opportunities: sales.opportunities,
    orderedOpportunityIds: sales.orderedOpportunityIds,
    orders: sales.orders,
  })
  if (outlook instanceof ApplicationError) {
    return outlook
  }
  return { target, probability, outlook, guards: sales.guards }
}
