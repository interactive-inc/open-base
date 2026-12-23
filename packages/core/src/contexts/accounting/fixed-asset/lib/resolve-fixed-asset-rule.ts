import { ConflictError } from "@open-base/core/lib/errors"
import {
  type DecliningRate,
  FixedAssetRules,
} from "@open-base/core/accounting/fixed-asset/lib/fixed-asset.rule"
import type { DepreciableAsset } from "@open-base/core/accounting/fixed-asset/lib/depreciation-input-rules"

/**
 * 資産に当てた規則。`version` は当てた版（`small:2022-04-01` など）、`residual_yen` は最後に残す備忘価額、
 * `rates` は定額法と200%定率法の率、`sme_annual_cap_yen` は特例の事業年度ごとの上限。
 */
export type FixedAssetRule = Readonly<{
  version: string
  residual_yen: number
  rates: DecliningRate | null
  sme_annual_cap_yen: number | null
}>

export class FixedAssetRuleResolver {
  private constructor() {}

  /** 定額法の償却率。耐用年数の逆数を小数第3位未満で切り上げた千分率。 */
  static readonly straightLineRate = (years: number) => Math.floor((1000 + years - 1) / years)

  /**
   * 取得日で規則の版を選び、方法に合う取得価額かを確かめる。定額法と200%定率法は耐用年数から率を決め、
   * 表に無い耐用年数の200%定率法は率を当てられない。少額の資産と一括償却資産は取得価額の上限を、
   * 特例は上限と期限を確かめ、期限を過ぎて次の版が無ければ当てる版が無い。貸付け（主要な事業として
   * 行われるものを除く。）の用に供した資産は、それを外す版では少額の資産、一括償却資産、特例にしない。
   */
  static resolveFixedAssetRule(content: DepreciableAsset): FixedAssetRule | ConflictError {
    const acquired = content.acquired_on
    const cost = content.acquisition_cost_yen

    if (content.method === "straight_line" || content.method === "declining_balance") {
      const version = FixedAssetRules.ruleVersionOn(
        FixedAssetRules.DEPRECIATION_RULE_VERSIONS.filter((item) => item.method === content.method),
        acquired,
      )

      const years = content.useful_life_years

      if (!version || years === null) {
        return new ConflictError("fixed_asset_rule_unavailable")
      }

      const rates =
        content.method === "straight_line"
          ? { rate: FixedAssetRuleResolver.straightLineRate(years), revised: null, guarantee: null }
          : (version.declining[years] ?? null)

      if (!rates) {
        return new ConflictError("fixed_asset_rate_unavailable")
      }

      return {
        version: `${content.method}:${version.id}`,
        residual_yen: version.residual_yen,
        rates,
        sme_annual_cap_yen: null,
      }
    }

    const small = FixedAssetRules.ruleVersionOn(FixedAssetRules.SMALL_ASSET_RULE_VERSIONS, acquired)

    if (!small) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    if (content.method === "immediate" || content.method === "lump_sum") {
      const below =
        content.method === "immediate" ? small.immediate_below_yen : small.lump_sum_below_yen

      if (cost >= below) {
        return new ConflictError("fixed_asset_cost_out_of_range")
      }

      if (small.excludes_non_core_lending && content.non_core_lending) {
        return new ConflictError("fixed_asset_lending_excluded")
      }

      return {
        version: `small:${small.id}`,
        residual_yen: 0,
        rates: null,
        sme_annual_cap_yen: null,
      }
    }

    const sme = FixedAssetRules.ruleVersionOn(
      FixedAssetRules.SME_SMALL_ASSET_RULE_VERSIONS,
      acquired,
    )

    if (!sme || (sme.ends_on !== null && content.service_started_on > sme.ends_on)) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    if (cost < small.immediate_below_yen || cost >= sme.below_yen) {
      return new ConflictError("fixed_asset_cost_out_of_range")
    }

    if (sme.excludes_non_core_lending && content.non_core_lending) {
      return new ConflictError("fixed_asset_lending_excluded")
    }

    return {
      version: `sme:${sme.id}`,
      residual_yen: 0,
      rates: null,
      sme_annual_cap_yen: sme.annual_cap_yen,
    }
  }
}
