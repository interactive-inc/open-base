import { ConflictError } from "@open-base/core/lib/errors"
import type { FixedAssetRule } from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import {
  type FiscalYear,
  fixedAssetMonthRules,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

export class SmallAssetCap {
  private constructor() {}

  /** 特例の事業年度ごとの上限。事業年度が1年未満なら月割りにし、1円未満を切り捨てる。 */
  static smeCapOf(annualCapYen: number, year: FiscalYear) {
    const range = fixedAssetMonthRules.fiscalYearRange(year)

    if (!range) {
      return 0
    }

    return Math.floor((annualCapYen * range.months) / 12)
  }

  /**
   * 中小企業者等の特例で一度に損金にする取得価額の合計が、事業年度の上限を超えないか。`used` はその事業年度に
   * 記録した合計、`adding` はこれから記録する合計。超えるなら失敗を返し、どの資産を特例から外すかは導入先が決める。
   */
  static checkSmeCap(
    rule: Pick<FixedAssetRule, "sme_annual_cap_yen">,
    year: FiscalYear,
    used: number,
    adding: number,
  ) {
    if (rule.sme_annual_cap_yen === null) {
      return new ConflictError("fixed_asset_rule_unavailable")
    }

    return used + adding > SmallAssetCap.smeCapOf(rule.sme_annual_cap_yen, year)
      ? new ConflictError("fixed_asset_sme_cap_exceeded")
      : null
  }
}
