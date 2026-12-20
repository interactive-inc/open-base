import {
  calculateTargetOutlook,
  type OutlookOpportunity,
  type OutlookOrder,
} from "@open-base/core/commerce/target/domain/policies/calculate-target-outlook.policy"
import {
  canManageTarget,
  canViewTarget,
} from "@open-base/core/commerce/target/domain/policies/target-visibility.policy"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

/** 合成側が商談と受注の公開操作から読む、期間の見込みと実績の元。 */
export type TargetSalesFacts = Readonly<{
  opportunities: readonly OutlookOpportunity[]
  orderedOpportunityIds: ReadonlySet<string>
  orders: readonly OutlookOrder[]
  /** 読める件数の上限を超えたか。超えたら見通しを出さない。 */
  truncated: boolean
  /** 読んだ後に商談か受注が変われば、保存のバッチを取り消す文。 */
  guards: readonly D1PreparedStatement[]
}>

/** 合成側が用意する。 */
export type TargetOutlookPreparation = Readonly<{
  /** 読む人の従業員。 */
  employeeId: string
  /** 商談と受注を読む時刻と、その会社の日付。 */
  asOf: string
  asOfDate: string
  /** 期間の商談と受注を読む。参照の権限か機能が無ければ合成側が拒否する。 */
  readSales: (period: Readonly<{ starts_on: string; ends_on: string }>) => Promise<TargetSalesFacts>
}>

export type TargetOutlookContext = Readonly<{
  targets: Pick<TargetRepository, "latest">
  probabilities: Pick<TargetProbabilityRepository, "forPeriod">
}>

/**
 * 目標の最新の版、同じ期間の確度の最新の版、期間の商談と受注から見通しを組み立てる。閲覧できない目標は、無い目標と
 * 区別しない。会社全体でない目標と確度の無い期間は、商談と受注を読む前に拒否する。
 */
export async function buildTargetOutlook(
  c: TargetOutlookContext,
  targetId: string,
  preparation: TargetOutlookPreparation,
  access: "view" | "manage",
) {
  const target = await c.targets.latest(targetId)
  if (!target || !canViewTarget(target.record, preparation.employeeId)) return "target_unavailable"
  if (target.record.status !== "active") return "target_cancelled"
  if (access === "manage" && !canManageTarget(target.record, preparation.employeeId))
    return "target_manager_required"
  if (target.record.scope.kind !== "company") return "target_outlook_unattributed"
  const period = { starts_on: target.record.starts_on, ends_on: target.record.ends_on }
  const probability = await c.probabilities.forPeriod(period)
  if (!probability) return "target_probability_unavailable"
  const sales = await preparation.readSales(period)
  if (sales.truncated) return "target_outlook_too_large"
  const outlook = calculateTargetOutlook({
    target,
    probability,
    asOf: preparation.asOf,
    asOfDate: preparation.asOfDate,
    opportunities: sales.opportunities,
    orderedOpportunityIds: sales.orderedOpportunityIds,
    orders: sales.orders,
  })
  if (typeof outlook === "string") return outlook
  return { target, probability, outlook, guards: sales.guards }
}
