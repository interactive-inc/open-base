import { ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DepreciableAssetValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciable-asset.value"
import type { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

type Props = Readonly<{
  id: string
  query: Readonly<{
    fiscalYear: Readonly<{ starts_on: string; ends_on: string }> | null
    years: number
  }>
}>

/**
 * 資産の償却の記録と、記録した後の予定。予定は最後に記録した事業年度の残りから始め、記録が無ければ `fiscalYear` から
 * 始める。その後は12か月の事業年度が続くとみなし、償却を終えるか `years` に達するまで計算する。予定は保存しない。
 * 使用中でない資産（除却しても損金の算入を続ける一括償却資産を除く）は予定を持たない。
 */
export class ReadFixedAssetSchedule {
  /** 予定を計算する事業年度の数の上限。 */
  private static readonly MAX_YEARS = 100

  constructor(
    c: Context,
    private readonly fixedAssetRepository: FixedAssetRepository = new FixedAssetRepository(c),
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const history = await this.fixedAssetRepository.history(props.id)

    if (!history) {
      return new NotFoundError("fixed_asset_not_found")
    }

    const first = history.asset.isDepreciating
      ? this.firstYearOf(history.last, props.query.fiscalYear)
      : null

    let projection: DepreciationLineValue[] = []
    let failure: string | null = null

    if (first) {
      const depreciable = DepreciableAssetValue.of(history.asset.version.content)

      const projected =
        depreciable instanceof ApplicationError
          ? depreciable
          : depreciable.project(
              history.last,
              first,
              Math.min(props.query.years, ReadFixedAssetSchedule.MAX_YEARS),
            )

      if (projected instanceof ApplicationError) {
        failure = projected.code
      } else {
        projection = projected
      }
    }

    return {
      id: props.id,
      revision: history.asset.revision,
      status: history.asset.status,
      method: history.asset.version.method,
      acquisition_cost_yen: history.asset.version.acquisition_cost_yen,
      residual_yen: history.asset.residualYen,
      rule_version: history.asset.ruleVersion,
      rule_review: history.asset.ruleReview,
      records: history.records,
      projection_starts: first,
      projection,
      projection_failure: failure,
    }
  }

  /** 予定を始める事業年度。最後に記録した年度に残りがあればその年度、無ければ次の年度。 */
  private firstYearOf(last: DepreciationLineValue | null, requested: Props["query"]["fiscalYear"]) {
    if (last) {
      return last.closesYear ? last.fiscal_year.following : last.fiscal_year
    }

    return requested && new FixedAssetYearValue(requested)
  }
}
