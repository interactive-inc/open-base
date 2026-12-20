import { ruleOf } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import {
  followingFiscalYear,
  projectDepreciation,
  type DepreciationLine,
} from "@open-base/core/accounting/fixed-asset/domain/policies/compute-depreciation.policy"
import {
  monthOf,
  type FiscalYear,
} from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

type Context = Readonly<{ assets: Pick<FixedAssetRepository, "history"> }>

/** 予定を計算する事業年度の数の上限。 */
export const MAX_SCHEDULE_YEARS = 100

/**
 * 資産の償却の記録と、記録した後の予定。予定は最後に記録した事業年度の残りから始め、記録が無ければ `fiscalYear` から
 * 始める。その後は12か月の事業年度が続くとみなし、償却を終えるか `years` に達するまで計算する。予定は保存しない。
 * 使用中でない資産（除却しても損金の算入を続ける一括償却資産を除く）は予定を持たない。
 */
export async function readFixedAssetSchedule(
  c: Context,
  id: string,
  query: Readonly<{ fiscalYear: FiscalYear | null; years: number }>,
) {
  const history = await c.assets.history(id)
  if (!history) return "fixed_asset_unavailable" as const
  const { snapshot, last, records, revision } = history
  const active =
    snapshot.status === "in_service" ||
    (snapshot.method === "lump_sum" &&
      (snapshot.status === "disposed" || snapshot.status === "sold"))
  const first = !active
    ? null
    : last
      ? last.to_month < monthOf(last.fiscal_year.ends_on)
        ? last.fiscal_year
        : followingFiscalYear(last.fiscal_year)
      : query.fiscalYear
  const rule = ruleOf(snapshot)
  let projection: DepreciationLine[] = []
  let failure: string | null = null
  if (first && typeof rule === "string") failure = rule
  else if (first && typeof rule !== "string") {
    const projected = projectDepreciation({
      content: snapshot,
      rule,
      last,
      first,
      years: Math.min(query.years, MAX_SCHEDULE_YEARS),
    })
    if (typeof projected === "string") failure = projected
    else projection = projected
  }
  return {
    id,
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
