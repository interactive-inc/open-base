import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import { DepreciableAssetValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciable-asset.value"
import type { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"
import {
  assetOf,
  fiscal2027,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

/** 失敗と「記録する月が無い」を例外にして、計算した値だけを取り出す。 */
function found<T>(value: T) {
  if (value === null || value instanceof ApplicationError) {
    throw new Error("no depreciation", { cause: value })
  }
  return value as Exclude<T, null | ApplicationError>
}
const depreciableOf = (extra: Parameters<typeof assetOf>[0] = {}) =>
  found(DepreciableAssetValue.of(new FixedAssetChangeValue(assetOf(extra)).content))
const year = (start: number) => ({
  starts_on: `${start}-04-01`,
  ends_on: `${start + 1}-03-31`,
})
const depreciate = (
  asset: DepreciableAssetValue,
  props: {
    last: DepreciationLineValue | null
    fiscalYear: { starts_on: string; ends_on: string }
    through: string
  },
) =>
  asset.depreciate(
    props.last,
    new FixedAssetYearValue(props.fiscalYear),
    new FixedAssetMonthValue({ value: props.through }),
  )
const project = (asset: DepreciableAssetValue, years: number) =>
  found(asset.project(null, new FixedAssetYearValue(fiscal2027), years))
const yearly = (asset: DepreciableAssetValue) => project(asset, 20).map((line) => line.amount_yen)

describe("定額法", () => {
  test("取得価額に償却率を掛けた額を毎年償却し、最後の年度に1円を残す", () => {
    expect(
      yearly(depreciableOf({ acquired_on: "2027-04-01", service_started_on: "2027-04-01" })),
    ).toEqual([200000, 200000, 200000, 200000, 199999])
  })

  test("供用した事業年度は供用の月から月割りにし、1か月未満は1か月に数える", () => {
    const asset = depreciableOf({ acquired_on: "2027-10-20", service_started_on: "2027-10-31" })
    expect(yearly(asset)).toEqual([100000, 200000, 200000, 200000, 200000, 99999])
  })

  test("償却率は耐用年数の逆数を小数第3位未満で切り上げる", () => {
    const asset = depreciableOf({
      useful_life_years: 3,
      acquired_on: "2027-04-01",
      service_started_on: "2027-04-01",
    })
    expect(asset.rule.rates?.rate).toBe(334)
    expect(yearly(asset)).toEqual([334000, 334000, 331999])
  })

  test("事業年度の中では月の数で按分した累計から記録した額を引く", () => {
    const asset = depreciableOf({ acquired_on: "2027-10-20", service_started_on: "2027-10-31" })
    const october = depreciate(asset, {
      last: null,
      fiscalYear: fiscal2027,
      through: "2027-10",
    })
    expect(october).toMatchObject({
      from_month: "2027-10",
      amount_yen: 16666,
      accumulated_yen: 16666,
    })
    // 11月と12月を飛ばしても、1月の記録で累計に追いつく。
    const january = depreciate(asset, {
      last: found(october),
      fiscalYear: fiscal2027,
      through: "2028-01",
    })
    expect(january).toMatchObject({
      from_month: "2027-11",
      amount_yen: 50000,
      accumulated_yen: 66666,
    })
    expect(
      depreciate(asset, {
        last: found(january),
        fiscalYear: fiscal2027,
        through: "2027-12",
      }),
    ).toBeNull()
  })

  test("1年未満の事業年度は率に月の数を掛けて12で割り、小数第3位未満を切り上げる", () => {
    const asset = depreciableOf({
      useful_life_years: 3,
      acquired_on: "2027-04-01",
      service_started_on: "2027-04-01",
    })
    const short = { starts_on: "2027-04-01", ends_on: "2027-09-30" }
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: short,
        through: "2027-09",
      }),
    ).toMatchObject({ amount_yen: 167000 })
  })
})

describe("200%定率法", () => {
  test("期首の帳簿価額に償却率を掛け、償却保証額を下回った年度から改定償却率に切り替える", () => {
    const asset = depreciableOf({
      method: "declining_balance",
      acquired_on: "2027-04-01",
      service_started_on: "2027-04-01",
    })
    const lines = project(asset, 10)
    expect(lines.map((line) => line.amount_yen)).toEqual([400000, 240000, 144000, 108000, 107999])
    expect(lines.map((line) => line.revised_base_yen)).toEqual([null, null, null, 216000, 216000])
    expect(lines.at(-1)?.book_after_yen).toBe(1)
  })

  test("移した資産は期首の償却累計額と改定取得価額から続ける", () => {
    const asset = depreciableOf({
      method: "declining_balance",
      service_started_on: "2024-04-01",
      acquired_on: "2024-04-01",
      opening: { on: "2027-04-01", accumulated_yen: 784000, revised_base_yen: 216000 },
    })
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: fiscal2027,
        through: "2028-03",
      }),
    ).toMatchObject({ amount_yen: 108000, accumulated_yen: 892000, revised_base_yen: 216000 })
    // 期首の状態の日が事業年度の初日でなければ、前の年度を記録していないとみなす。
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: year(2028),
        through: "2029-03",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_unrecorded" })
  })
})

describe("一括償却資産と少額の資産", () => {
  test("一括償却資産は供用の月によらず事業年度の月の数を36で割った割合で償却する", () => {
    const asset = depreciableOf({
      method: "lump_sum",
      useful_life_years: null,
      acquisition_cost_yen: 180000,
      acquired_on: "2028-02-01",
      service_started_on: "2028-02-01",
      property_tax_class: null,
    })
    expect(yearly(asset)).toEqual([60000, 60000, 60000])
    const february = depreciate(asset, {
      last: null,
      fiscalYear: fiscal2027,
      through: "2028-02",
    })
    expect(february).toMatchObject({ from_month: "2027-04", amount_yen: 55000, elapsed_months: 11 })
  })

  test("少額の資産は供用の月に全額を損金にし、備忘価額を残さない", () => {
    const asset = depreciableOf({
      method: "immediate",
      useful_life_years: null,
      acquisition_cost_yen: 98000,
      service_started_on: "2027-06-01",
    })
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: fiscal2027,
        through: "2027-05",
      }),
    ).toBeNull()
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: fiscal2027,
        through: "2027-07",
      }),
    ).toMatchObject({ from_month: "2027-06", amount_yen: 98000, book_after_yen: 0 })
  })
})

describe("事業年度の続き", () => {
  test("前の事業年度の最後の月まで記録していなければ計算せず、供用した年度より後から始めない", () => {
    const asset = depreciableOf({ acquired_on: "2027-04-01", service_started_on: "2027-04-01" })
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: year(2028),
        through: "2028-04",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_unrecorded" })
    const september = found(
      depreciate(asset, {
        last: null,
        fiscalYear: fiscal2027,
        through: "2027-09",
      }),
    )
    expect(
      depreciate(asset, {
        last: september,
        fiscalYear: year(2028),
        through: "2028-04",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_unrecorded" })
    expect(
      depreciate(asset, {
        last: september,
        fiscalYear: { starts_on: "2027-04-01", ends_on: "2027-12-31" },
        through: "2027-10",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_mismatch" })
    expect(
      depreciate(asset, {
        last: null,
        fiscalYear: fiscal2027,
        through: "2028-04",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_month_outside_year" })
  })

  test("償却を終えた資産は記録しない", () => {
    const asset = depreciableOf({ acquired_on: "2027-04-01", service_started_on: "2027-04-01" })
    const lines = project(asset, 10)
    const done = lines.at(-1)!
    expect(
      depreciate(asset, {
        last: done,
        fiscalYear: year(2032),
        through: "2033-03",
      }),
    ).toBeNull()
  })
})
