import { ConflictError } from "@open-base/core/lib/errors"
import { DepreciationRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-rule-version.value"
import type { FixedAssetContentValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-content.value"
import type { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"
import { SmallAssetRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/small-asset-rule-version.value"
import { SmeAssetRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/sme-asset-rule-version.value"

type Props = Readonly<{
  /** 当てた版（`small:2022-04-01` など）。 */
  version: string
  /** 最後に残す備忘価額。 */
  residual_yen: number
  /** 定額法と200%定率法の率。 */
  rates: Readonly<{ rate: number; revised: number | null; guarantee: number | null }> | null
  /** 中小企業者等の特例の、12か月の事業年度の上限。 */
  sme_annual_cap_yen: number | null
}>

/** 資産に当てた規則。 */
export class FixedAssetRuleValue {
  readonly version
  readonly residual_yen
  readonly rates
  readonly sme_annual_cap_yen

  constructor(props: Props) {
    this.version = props.version
    this.residual_yen = props.residual_yen
    this.rates = props.rates
    this.sme_annual_cap_yen = props.sme_annual_cap_yen
    Object.freeze(this)
  }

  /** 取得日で規則の版を選び、方法に合う取得価額かを確かめる。 */
  static resolve(content: FixedAssetContentValue) {
    switch (content.method) {
      case "straight_line":
      case "declining_balance":
        return FixedAssetRuleValue.overUsefulLife(content, content.method)
      case "lump_sum":
      case "immediate":
        return FixedAssetRuleValue.small(content)
      case "immediate_sme":
        return FixedAssetRuleValue.sme(content)
    }
  }

  /** 特例の事業年度の上限。事業年度が1年未満なら月割りにし、1円未満を切り捨てる。特例でなければ null。 */
  smeCapFor(year: FixedAssetYearValue) {
    return this.sme_annual_cap_yen === null
      ? null
      : Math.floor((this.sme_annual_cap_yen * year.months) / 12)
  }

  /**
   * 特例で一度に損金にする取得価額の合計が、事業年度の上限を超えないか。`used` はその事業年度に記録した合計、
   * `adding` はこれから記録する合計。超えるなら失敗を返し、どの資産を特例から外すかは導入先が決める。
   */
  checkSmeCap(year: FixedAssetYearValue, used: number, adding: number) {
    const cap = this.smeCapFor(year)

    if (cap === null) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    return used + adding > cap ? new ConflictError("fixed_asset_sme_cap_exceeded") : null
  }

  /** 定額法と200%定率法。耐用年数から率を決め、表に無い耐用年数の200%定率法には率を当てられない。 */
  private static overUsefulLife(
    content: FixedAssetContentValue,
    method: "straight_line" | "declining_balance",
  ) {
    const version = DepreciationRuleVersionValue.on(method, content.acquired_on)

    if (!version || content.useful_life_years === null) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    const rates = version.ratesFor(content.useful_life_years)

    if (!rates) {
      return new ConflictError("fixed_asset_rate_unavailable")
    }

    return new FixedAssetRuleValue({
      version: `${method}:${version.id}`,
      residual_yen: version.residual_yen,
      rates,
      sme_annual_cap_yen: null,
    })
  }

  /** 少額の資産と一括償却資産。取得価額の上限を確かめ、貸付けの資産を外す版ではその資産に当てない。 */
  private static small(content: FixedAssetContentValue) {
    const version = SmallAssetRuleVersionValue.on(content.acquired_on)

    if (!version) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    if (
      SmallAssetRuleVersionValue.needsFiscalYear(content.acquired_on) &&
      !content.acquisition_fiscal_year
    ) {
      return new ConflictError("fixed_asset_acquisition_fiscal_year_required")
    }

    if (
      content.acquisition_fiscal_year &&
      content.acquisition_fiscal_year.starts_on < "1998-04-01"
    ) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    const below =
      content.method === "immediate" ? version.immediate_below_yen : version.lump_sum_below_yen

    if (content.acquisition_cost_yen >= below) {
      return new ConflictError("fixed_asset_cost_out_of_range")
    }

    if (version.excludes_non_core_lending && content.non_core_lending) {
      return new ConflictError("fixed_asset_lending_excluded")
    }

    return new FixedAssetRuleValue({
      version: `small:${version.id}`,
      residual_yen: 0,
      rates: null,
      sme_annual_cap_yen: null,
    })
  }

  /** 特例。取得価額が少額の資産の上限以上で特例の上限未満かと、期限までに供用したかを確かめる。 */
  private static sme(content: FixedAssetContentValue) {
    const small = SmallAssetRuleVersionValue.on(content.acquired_on)
    const version = SmeAssetRuleVersionValue.on(content.acquired_on)

    if (!small || !version || content.service_started_on > version.ends_on) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    if (
      content.acquisition_cost_yen < small.immediate_below_yen ||
      content.acquisition_cost_yen >= version.below_yen
    ) {
      return new ConflictError("fixed_asset_cost_out_of_range")
    }

    if (version.excludes_non_core_lending && content.non_core_lending) {
      return new ConflictError("fixed_asset_lending_excluded")
    }

    return new FixedAssetRuleValue({
      version: `sme:${version.id}`,
      residual_yen: 0,
      rates: null,
      sme_annual_cap_yen: version.annual_cap_yen,
    })
  }
}
