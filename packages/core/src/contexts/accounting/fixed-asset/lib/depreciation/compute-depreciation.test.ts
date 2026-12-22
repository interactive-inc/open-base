import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import {
  type DepreciationLine,
  DepreciationCalculator,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import {
  type FixedAssetRule,
  FixedAssetRuleResolver,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import type { FixedAssetContent } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import {
  assetOf,
  fiscal2027,
} from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

const contentOf = (extra: Partial<FixedAssetContent> = {}) => assetOf(extra) as FixedAssetContent
const ruleFor = (content: FixedAssetContent) => {
  const rule = FixedAssetRuleResolver.resolveFixedAssetRule(content)
  if (rule instanceof ApplicationError) {
    throw rule
  }
  return rule as FixedAssetRule
}
const year = (start: number) => ({
  starts_on: `${start}-04-01`,
  ends_on: `${start + 1}-03-31`,
})
const yearly = (content: FixedAssetContent) =>
  (
    DepreciationCalculator.projectDepreciation({
      content,
      rule: ruleFor(content),
      last: null,
      first: fiscal2027,
      years: 20,
    }) as DepreciationLine[]
  ).map((line) => line.amount_yen)

describe("定額法", () => {
  test("取得価額に償却率を掛けた額を毎年償却し、最後の年度に1円を残す", () => {
    expect(yearly(contentOf({ service_started_on: "2027-04-01" }))).toEqual([
      200000, 200000, 200000, 200000, 199999,
    ])
  })

  test("供用した事業年度は供用の月から月割りにし、1か月未満は1か月に数える", () => {
    const content = contentOf({ acquired_on: "2027-10-20", service_started_on: "2027-10-31" })
    expect(yearly(content)).toEqual([100000, 200000, 200000, 200000, 200000, 99999])
  })

  test("償却率は耐用年数の逆数を小数第3位未満で切り上げる", () => {
    const content = contentOf({ useful_life_years: 3, service_started_on: "2027-04-01" })
    expect(ruleFor(content).rates?.rate).toBe(334)
    expect(yearly(content)).toEqual([334000, 334000, 331999])
  })

  test("事業年度の中では月の数で按分した累計から記録した額を引く", () => {
    const content = contentOf({ acquired_on: "2027-10-20", service_started_on: "2027-10-31" })
    const rule = ruleFor(content)
    const october = DepreciationCalculator.computeDepreciation({
      content,
      rule,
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
    const january = DepreciationCalculator.computeDepreciation({
      content,
      rule,
      last: october as DepreciationLine,
      fiscalYear: fiscal2027,
      through: "2028-01",
    })
    expect(january).toMatchObject({
      from_month: "2027-11",
      amount_yen: 50000,
      accumulated_yen: 66666,
    })
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: january as DepreciationLine,
        fiscalYear: fiscal2027,
        through: "2027-12",
      }),
    ).toBeNull()
  })

  test("1年未満の事業年度は率に月の数を掛けて12で割り、小数第3位未満を切り上げる", () => {
    const content = contentOf({ useful_life_years: 3, service_started_on: "2027-04-01" })
    const short = { starts_on: "2027-04-01", ends_on: "2027-09-30" }
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule: ruleFor(content),
        last: null,
        fiscalYear: short,
        through: "2027-09",
      }),
    ).toMatchObject({ amount_yen: 167000 })
  })
})

describe("200%定率法", () => {
  test("期首の帳簿価額に償却率を掛け、償却保証額を下回った年度から改定償却率に切り替える", () => {
    const content = contentOf({ method: "declining_balance", service_started_on: "2027-04-01" })
    const lines = DepreciationCalculator.projectDepreciation({
      content,
      rule: ruleFor(content),
      last: null,
      first: fiscal2027,
      years: 10,
    }) as DepreciationLine[]
    expect(lines.map((line) => line.amount_yen)).toEqual([400000, 240000, 144000, 108000, 107999])
    expect(lines.map((line) => line.revised_base_yen)).toEqual([null, null, null, 216000, 216000])
    expect(lines.at(-1)?.book_after_yen).toBe(1)
  })

  test("移した資産は期首の償却累計額と改定取得価額から続ける", () => {
    const content = contentOf({
      method: "declining_balance",
      service_started_on: "2024-04-01",
      acquired_on: "2024-04-01",
      opening: { on: "2027-04-01", accumulated_yen: 784000, revised_base_yen: 216000 },
    })
    const rule = ruleFor(content)
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: null,
        fiscalYear: fiscal2027,
        through: "2028-03",
      }),
    ).toMatchObject({ amount_yen: 108000, accumulated_yen: 892000, revised_base_yen: 216000 })
    // 期首の状態の日が事業年度の初日でなければ、前の年度を記録していないとみなす。
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: null,
        fiscalYear: year(2028),
        through: "2029-03",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_unrecorded" })
  })
})

describe("一括償却資産と少額の資産", () => {
  test("一括償却資産は供用の月によらず事業年度の月の数を36で割った割合で償却する", () => {
    const content = contentOf({
      method: "lump_sum",
      useful_life_years: null,
      acquisition_cost_yen: 180000,
      acquired_on: "2028-02-01",
      service_started_on: "2028-02-01",
      property_tax_class: null,
    })
    expect(yearly(content)).toEqual([60000, 60000, 60000])
    const rule = ruleFor(content)
    const february = DepreciationCalculator.computeDepreciation({
      content,
      rule,
      last: null,
      fiscalYear: fiscal2027,
      through: "2028-02",
    })
    expect(february).toMatchObject({ from_month: "2027-04", amount_yen: 55000, elapsed_months: 11 })
  })

  test("少額の資産は供用の月に全額を損金にし、備忘価額を残さない", () => {
    const content = contentOf({
      method: "immediate",
      useful_life_years: null,
      acquisition_cost_yen: 98000,
      service_started_on: "2027-06-01",
    })
    const rule = ruleFor(content)
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: null,
        fiscalYear: fiscal2027,
        through: "2027-05",
      }),
    ).toBeNull()
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: null,
        fiscalYear: fiscal2027,
        through: "2027-07",
      }),
    ).toMatchObject({ from_month: "2027-06", amount_yen: 98000, book_after_yen: 0 })
  })
})

describe("事業年度の続き", () => {
  test("前の事業年度の最後の月まで記録していなければ計算せず、供用した年度より後から始めない", () => {
    const content = contentOf({ service_started_on: "2027-04-01" })
    const rule = ruleFor(content)
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: null,
        fiscalYear: year(2028),
        through: "2028-04",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_unrecorded" })
    const september = DepreciationCalculator.computeDepreciation({
      content,
      rule,
      last: null,
      fiscalYear: fiscal2027,
      through: "2027-09",
    }) as DepreciationLine
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: september,
        fiscalYear: year(2028),
        through: "2028-04",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_unrecorded" })
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: september,
        fiscalYear: { starts_on: "2027-04-01", ends_on: "2027-12-31" },
        through: "2027-10",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_year_mismatch" })
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: null,
        fiscalYear: fiscal2027,
        through: "2028-04",
      }),
    ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_month_outside_year" })
  })

  test("償却を終えた資産は記録しない", () => {
    const content = contentOf({ service_started_on: "2027-04-01" })
    const rule = ruleFor(content)
    const lines = DepreciationCalculator.projectDepreciation({
      content,
      rule,
      last: null,
      first: fiscal2027,
      years: 10,
    }) as DepreciationLine[]
    const done = lines.at(-1)!
    expect(
      DepreciationCalculator.computeDepreciation({
        content,
        rule,
        last: done,
        fiscalYear: year(2032),
        through: "2033-03",
      }),
    ).toBeNull()
  })
})
