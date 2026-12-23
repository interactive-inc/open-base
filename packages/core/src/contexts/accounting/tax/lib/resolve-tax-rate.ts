import { UnprocessableError } from "@open-base/core/lib/errors"
import {
  type TaxCategory,
  type TaxRate,
  type TaxRateVersion,
  type TaxTransitionalRule,
  TaxRateRules,
} from "@open-base/core/accounting/tax/lib/tax-rate.rule"
import type { TaxLine } from "@open-base/core/accounting/tax/lib/tax-line-rules"

/** 明細に当てた税率と、選んだ規則の版。非課税、不課税、免税の明細は税率を持たない。 */
export type ResolvedTaxRate = Readonly<{
  version: string
  category: TaxCategory
  rate: TaxRate | null
  transitional: NonNullable<TaxLine["transitional"]>["type"] | null
}>

export class TaxRateResolver {
  private constructor() {}

  /** 取引の日付を含む版。版の無い日付はnullで、呼び出し側は計算を止める。 */
  static selectTaxRateVersion(on: string): TaxRateVersion | null {
    return (
      TaxRateRules.TAX_RATE_VERSIONS.find(
        (version) => version.starts_on <= on && (version.ends_on === null || on <= version.ends_on),
      ) ?? null
    )
  }

  private static qualifies(rule: TaxTransitionalRule, claim: NonNullable<TaxLine["transitional"]>) {
    if (claim.type === "subscription") {
      return (
        claim.concluded_on < rule.subscription.concluded_before &&
        claim.received_on < rule.subscription.received_before
      )
    }

    return (
      claim.presented_on < rule.mail_order.presented_before &&
      claim.applied_on < rule.mail_order.applied_before
    )
  }

  /**
   * 明細の取引の日付で版を選び、区分の税率を当てる。経過措置を申告した明細は、その版に経過措置があり、
   * 区分と判定の日付が要件に合うときだけ経過措置の税率にする。合わなければ黙って通常の税率にせず拒否する。
   */
  static resolveTaxRate(line: TaxLine): ResolvedTaxRate | UnprocessableError {
    const version = TaxRateResolver.selectTaxRateVersion(line.taxed_on)

    if (!version) {
      return new UnprocessableError("tax_rule_unavailable")
    }

    if (line.transitional) {
      const rule = version.transitional

      if (
        !rule ||
        rule.category !== line.category ||
        !TaxRateResolver.qualifies(rule, line.transitional)
      ) {
        return new UnprocessableError("tax_transitional_not_applicable")
      }

      return {
        version: version.id,
        category: line.category,
        rate: rule.rate,
        transitional: line.transitional.type,
      }
    }

    const rate =
      line.category === "standard" ||
      line.category === "reduced_food" ||
      line.category === "reduced_newspaper"
        ? version.rates[line.category]
        : null

    return { version: version.id, category: line.category, rate, transitional: null }
  }
}
