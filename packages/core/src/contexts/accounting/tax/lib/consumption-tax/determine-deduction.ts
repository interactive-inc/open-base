import { UnprocessableError } from "@open-base/core/lib/errors"
import {
  type TaxDeductionVersion,
  type TaxUnregisteredCapVersion,
  TaxDeductionRules,
} from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction.rule"
import type { TaxDeductionInput } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction-input-rules"
import type { TaxRatio } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-ratio-rules"

/** 仕入の額（税込）のうち、同じ割合で控除する部分。 */
type TaxDeductionPortion = Readonly<{ inclusive_minor: number; ratio: TaxRatio }>

type TaxDeductionResult = Readonly<{
  rule_version: string
  cap_version: string | null
  reason: "registered" | "unregistered" | "records_missing" | "not_taxable"
  portions: readonly TaxDeductionPortion[]
}>

export class TaxDeductionCalculator {
  private constructor() {}

  private static readonly FULL: TaxRatio = { numerator: 1, denominator: 1 }
  private static readonly NONE: TaxRatio = { numerator: 0, denominator: 1 }

  static selectDeductionVersion(on: string): TaxDeductionVersion | null {
    return (
      TaxDeductionRules.TAX_DEDUCTION_VERSIONS.find(
        (version) => version.starts_on <= on && (version.ends_on === null || on <= version.ends_on),
      ) ?? null
    )
  }

  /** 課税期間の初日で上限の版を選ぶ。最初の版より前に始まる課税期間はnullで、上限を当てない。 */
  static selectCapVersion(periodStartsOn: string): TaxUnregisteredCapVersion | null {
    return (
      TaxDeductionRules.TAX_UNREGISTERED_CAP_VERSIONS.findLast(
        (version) => version.periods_from <= periodStartsOn,
      ) ?? null
    )
  }

  /** 上限の中と外に分ける。既に上限を超えていれば全額が外になる。 */
  private static splitByCap(amount: number, prior: number, cap: number) {
    const within = Math.min(amount, Math.max(0, cap - prior))

    return { within, over: amount - within }
  }

  /**
   * 仕入の控除できる割合を、取引の日付の版で示す。登録のある相手は全額、登録の無い相手は経過措置の割合を
   * 課税期間の上限の中だけに当て、上限を超えた部分と、帳簿と請求書等を保存しない仕入は控除しない。
   * どの特例を使うか、税額をどう積み上げるかは導入先が決める。
   */
  static determineDeduction(input: TaxDeductionInput): TaxDeductionResult | UnprocessableError {
    const version = TaxDeductionCalculator.selectDeductionVersion(input.taxed_on)

    if (!version) {
      return new UnprocessableError("tax_rule_unavailable")
    }

    const base = { rule_version: version.id, cap_version: null }
    const all = (ratio: TaxRatio) => [{ inclusive_minor: input.inclusive_minor, ratio }]

    if (
      input.category !== "standard" &&
      input.category !== "reduced_food" &&
      input.category !== "reduced_newspaper"
    ) {
      return { ...base, reason: "not_taxable", portions: all(TaxDeductionCalculator.NONE) }
    }

    if (!input.records_kept) {
      return { ...base, reason: "records_missing", portions: all(TaxDeductionCalculator.NONE) }
    }

    if (input.supplier === "registered") {
      return { ...base, reason: "registered", portions: all(TaxDeductionCalculator.FULL) }
    }

    const ratio = version.unregistered_ratio

    const cap = input.period
      ? TaxDeductionCalculator.selectCapVersion(input.period.starts_on)
      : null

    if (!cap || !input.period) {
      return { ...base, reason: "unregistered", portions: all(ratio) }
    }

    const source = TaxDeductionCalculator.splitByCap(
      input.inclusive_minor,
      input.period.prior_inclusive_minor,
      cap.cap_inclusive_minor,
    )

    const within = source.within
    const over = source.over

    const portions = [
      { inclusive_minor: within, ratio },
      { inclusive_minor: over, ratio: TaxDeductionCalculator.NONE },
    ].filter((portion) => portion.inclusive_minor > 0)

    if (!portions.length) {
      portions.push({ inclusive_minor: 0, ratio })
    }

    return { rule_version: version.id, cap_version: cap.id, reason: "unregistered", portions }
  }
}
