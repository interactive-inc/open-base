import { ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FixedAssetRuleResolver } from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import {
  type DepreciationLine,
  DepreciationCalculator,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import {
  type FiscalYear,
  fixedAssetMonthRules,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

/** 予定を計算する事業年度の数の上限。 */
export const MAX_SCHEDULE_YEARS = 100

type Props = Readonly<{
  id: string
  query: Readonly<{ fiscalYear: FiscalYear | null; years: number }>
}>

/**
 * 資産の償却の記録と、記録した後の予定。予定は最後に記録した事業年度の残りから始め、記録が無ければ `fiscalYear` から
 * 始める。その後は12か月の事業年度が続くとみなし、償却を終えるか `years` に達するまで計算する。予定は保存しない。
 * 使用中でない資産（除却しても損金の算入を続ける一括償却資産を除く）は予定を持たない。
 */
export class ReadFixedAssetSchedule {
  constructor(
    c: Context,
    private readonly fixedAssetRepository: FixedAssetRepository = new FixedAssetRepository(c),
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const history = await this.fixedAssetRepository.history(props.id)

    if (!history) {
      return new NotFoundError("fixed_asset_unavailable")
    }

    const snapshot = history.snapshot
    const last = history.last
    const records = history.records
    const revision = history.revision

    const active =
      snapshot.status === "in_service" ||
      (snapshot.method === "lump_sum" &&
        (snapshot.status === "disposed" || snapshot.status === "sold"))

    const first = !active
      ? null
      : last
        ? last.to_month < fixedAssetMonthRules.monthOf(last.fiscal_year.ends_on)
          ? last.fiscal_year
          : DepreciationCalculator.followingFiscalYear(last.fiscal_year)
        : props.query.fiscalYear

    const rule = FixedAssetRuleResolver.resolveFixedAssetRule(snapshot)
    let projection: DepreciationLine[] = []
    let failure: string | null = null

    if (first && rule instanceof ApplicationError) {
      failure = rule.code
    } else if (first && !(rule instanceof ApplicationError)) {
      const projected = DepreciationCalculator.projectDepreciation({
        content: snapshot,
        rule,
        last,
        first,
        years: Math.min(props.query.years, MAX_SCHEDULE_YEARS),
      })

      if (projected instanceof ApplicationError) {
        failure = projected.code
      } else {
        projection = projected
      }
    }

    return {
      id: props.id,
      revision,
      status: snapshot.status,
      method: snapshot.method,
      acquisition_cost_yen: snapshot.acquisition_cost_yen,
      residual_yen: snapshot.residual_yen,
      rule_version: snapshot.rule_version,
      records,
      projection_starts: first,
      projection,
      projection_failure: failure,
    }
  }
}
