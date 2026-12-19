import {
  TAX_RATE_VERSIONS,
  type TaxCategory,
  type TaxRate,
  type TaxRateVersion,
  type TaxTransitionalRule,
} from "@open-base/core/accounting/tax/domain/catalogs/tax-rate.catalog"
import type { TaxLine } from "@open-base/core/accounting/tax/domain/schemas/tax-line.schema"

/** 明細に当てた税率と、選んだ規則の版。非課税、不課税、免税の明細は税率を持たない。 */
export type ResolvedTaxRate = Readonly<{
  version: string
  category: TaxCategory
  rate: TaxRate | null
  transitional: NonNullable<TaxLine["transitional"]>["type"] | null
}>

export type TaxRateFailure = "tax_rule_unavailable" | "tax_transitional_not_applicable"

/** 取引の日付を含む版。版の無い日付はnullで、呼び出し側は計算を止める。 */
export function selectTaxRateVersion(on: string): TaxRateVersion | null {
  return (
    TAX_RATE_VERSIONS.find(
      (version) => version.starts_on <= on && (version.ends_on === null || on <= version.ends_on),
    ) ?? null
  )
}

function qualifies(rule: TaxTransitionalRule, claim: NonNullable<TaxLine["transitional"]>) {
  if (claim.type === "subscription")
    return (
      claim.concluded_on < rule.subscription.concluded_before &&
      claim.received_on < rule.subscription.received_before
    )
  return (
    claim.presented_on < rule.mail_order.presented_before &&
    claim.applied_on < rule.mail_order.applied_before
  )
}

/**
 * 明細の取引の日付で版を選び、区分の税率を当てる。経過措置を申告した明細は、その版に経過措置があり、
 * 区分と判定の日付が要件に合うときだけ経過措置の税率にする。合わなければ黙って通常の税率にせず拒否する。
 */
export function resolveTaxRate(line: TaxLine): ResolvedTaxRate | TaxRateFailure {
  const version = selectTaxRateVersion(line.taxed_on)
  if (!version) return "tax_rule_unavailable"
  const { category, transitional } = line
  if (transitional) {
    const rule = version.transitional
    if (!rule || rule.category !== category || !qualifies(rule, transitional))
      return "tax_transitional_not_applicable"
    return { version: version.id, category, rate: rule.rate, transitional: transitional.type }
  }
  const rate =
    category === "standard" || category === "reduced_food" || category === "reduced_newspaper"
      ? version.rates[category]
      : null
  return { version: version.id, category, rate, transitional: null }
}
