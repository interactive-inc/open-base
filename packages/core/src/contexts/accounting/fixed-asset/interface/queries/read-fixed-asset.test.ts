import { ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { expect, test } from "vitest"
import { ReadFixedAssetSchedule } from "@open-base/core/accounting/fixed-asset/interface/queries/read-fixed-asset-schedule"
import { ReadPropertyTaxAssets } from "@open-base/core/accounting/fixed-asset/interface/queries/read-property-tax-assets"
import type { DepreciationState } from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import {
  assetOf,
  fiscal2027,
  snapshotOf,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

function history(snapshot = snapshotOf(null, assetOf()), last: DepreciationState | null = null) {
  return repositoryFake(FixedAssetRepository, {
    history: async () => ({ revision: 1, snapshot, records: [], last }),
  })
}

test("記録が無ければ指定の事業年度から予定を作り、償却を終えるまで計算する", async () => {
  const result = await new ReadFixedAssetSchedule(unitContext, history()).execute({
    id: "id",
    query: {
      fiscalYear: fiscal2027,
      years: 10,
    },
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.projection_starts).toEqual(fiscal2027)
  expect(result.projection.map((line) => line.amount_yen)).toEqual([
    200000, 200000, 200000, 200000, 199999,
  ])
  expect(result.projection_failure).toBeNull()
})

test("事業年度の途中まで記録していれば、その年度の残りから予定を作る", async () => {
  const last: DepreciationState = {
    to_month: "2027-09",
    fiscal_year: fiscal2027,
    accumulated_yen: 100000,
    fy_accumulated_before_yen: 0,
    revised_base_yen: null,
    elapsed_months: null,
    book_after_yen: 900000,
  }
  const result = await new ReadFixedAssetSchedule(
    unitContext,
    history(snapshotOf(null, assetOf()), last),
  ).execute({
    id: "id",
    query: {
      fiscalYear: null,
      years: 2,
    },
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.projection.map((line) => [line.from_month, line.amount_yen])).toEqual([
    ["2027-10", 100000],
    ["2028-04", 200000],
  ])
})

test("資産が無ければ読めず、事業年度を指定せず記録も無ければ予定を作らない", async () => {
  const missing = repositoryFake(FixedAssetRepository, { history: async () => null })
  expect(
    await new ReadFixedAssetSchedule(unitContext, missing).execute({
      id: "id",
      query: { fiscalYear: null, years: 1 },
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "fixed_asset_unavailable" })
  const result = await new ReadFixedAssetSchedule(unitContext, history()).execute({
    id: "id",
    query: {
      fiscalYear: null,
      years: 1,
    },
  })
  if (result instanceof ApplicationError) {
    throw result
  }
  expect(result.projection).toEqual([])
})

test("償却資産の申告は1月1日に持っていた資産を市町村ごとに並べ、少額の資産と一括償却資産は数だけを返す", async () => {
  const rack = snapshotOf(null, assetOf())
  const press = snapshotOf(
    null,
    assetOf({ location: { municipality: "Another City", detail: null } }),
  )
  const repository = repositoryFake(FixedAssetRepository, {
    heldOn: async (date: string, limit: number) => {
      expect([date, limit]).toEqual(["2028-01-01", 1001])
      return {
        assets: [
          { revision: 1, snapshot: press },
          { revision: 1, snapshot: rack },
        ],
        excluded: { lump_sum: 2 },
      }
    },
  })
  const result = await new ReadPropertyTaxAssets(unitContext, repository).execute({ year: 2028 })
  expect(result).toMatchObject({
    as_of: "2028-01-01",
    deadline: "2028-01-31",
    excluded: { immediate: 0, lump_sum: 2 },
    truncated: false,
  })
  expect(
    result.municipalities.map((group) => [group.municipality, group.acquisition_cost_total_yen]),
  ).toEqual([
    ["Another City", 1000000],
    ["Example City", 1000000],
  ])
})
