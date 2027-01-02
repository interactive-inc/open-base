import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { DepreciationRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-rule-version.value"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { FixedAssetRuleValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-rule.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"
import { assetOf } from "@open-base/core/accounting/fixed-asset/test/fixed-asset.test-support"

type Extra = Parameters<typeof assetOf>[0]

const resolve = (extra: Extra) =>
  FixedAssetRuleValue.resolve(new FixedAssetChangeValue(assetOf(extra)).content)
const small = (
  method: "immediate" | "lump_sum" | "immediate_sme",
  cost: number,
  on = "2027-05-01",
  extra: Extra = {},
) =>
  resolve({
    method,
    useful_life_years: null,
    acquisition_cost_yen: cost,
    acquired_on: on,
    service_started_on: on,
    ...extra,
  })

test("定額法の率は耐用年数から導き、備忘価額は1円にする", () => {
  const straight = DepreciationRuleVersionValue.on("straight_line", "2027-04-10")
  expect(straight?.ratesFor(5)?.rate).toBe(200)
  expect(straight?.ratesFor(3)?.rate).toBe(334)
  expect(straight?.ratesFor(7)?.rate).toBe(143)
  expect(resolve({})).toEqual({
    version: "straight_line:2007-04-01",
    residual_yen: 1,
    rates: { rate: 200, revised: null, guarantee: null },
    sme_annual_cap_yen: null,
  })
})

test("200%定率法は耐用年数省令の別表第十の率を当てる", () => {
  expect(resolve({ method: "declining_balance", useful_life_years: 21 })).toMatchObject({
    rates: { rate: 95, revised: 100, guarantee: 3335 },
  })
  expect(resolve({ method: "declining_balance", useful_life_years: 100 })).toMatchObject({
    rates: { rate: 20, revised: 20, guarantee: 742 },
  })
})

test("版より前に取得した資産には率を当てない", () => {
  expect(
    resolve({
      method: "declining_balance",
      acquired_on: "2012-03-31",
      service_started_on: "2012-04-01",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_rule_unavailable" })
})

test("少額の資産と一括償却資産は取得価額の上限未満に限り、備忘価額を残さない", () => {
  expect(small("immediate", 99999)).toMatchObject({ version: "small:2022-04-01", residual_yen: 0 })
  expect(small("immediate", 100000)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_cost_out_of_range",
  })
  expect(small("lump_sum", 199999)).toMatchObject({ residual_yen: 0 })
  expect(small("lump_sum", 200000)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_cost_out_of_range",
  })
})

test("2022年4月1日以後に取得し主要な事業でない貸付けに使う資産は、少額の資産、一括償却資産、特例にしない", () => {
  const lent = { non_core_lending: true } as const
  expect(small("immediate", 50000, "2022-04-01", lent)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_lending_excluded",
  })
  expect(small("lump_sum", 150000, "2027-05-01", lent)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_lending_excluded",
  })
  expect(small("immediate_sme", 350000, "2027-05-01", lent)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_lending_excluded",
  })
  expect(small("immediate_sme", 250000, "2022-04-01", lent)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_lending_excluded",
  })
  expect(small("immediate", 50000, "2022-03-31", lent)).toMatchObject({
    version: "small:1998-04-01",
  })
  expect(small("immediate_sme", 250000, "2022-03-31", lent)).toMatchObject({
    version: "sme:2006-04-01",
  })
  expect(small("lump_sum", 150000, "2022-03-31")).toMatchObject({ version: "small:1998-04-01" })
  expect(small("immediate_sme", 250000, "2024-05-01")).toMatchObject({
    version: "sme:2022-04-01",
  })
  expect(
    resolve({ ...lent, acquired_on: "2027-05-01", service_started_on: "2027-05-01" }),
  ).toMatchObject({
    version: "straight_line:2007-04-01",
  })
})

test("特例は少額の資産の上限以上で版の上限未満に限り、期限を過ぎて供用した資産には当てない", () => {
  expect(small("immediate_sme", 399999)).toMatchObject({
    version: "sme:2026-04-01",
    sme_annual_cap_yen: 3000000,
  })
  expect(small("immediate_sme", 400000)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_cost_out_of_range",
  })
  expect(small("immediate_sme", 99999)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_cost_out_of_range",
  })
  expect(small("immediate_sme", 350000, "2025-05-01")).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_cost_out_of_range",
  })
  expect(small("immediate_sme", 350000, "2029-04-01")).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_rule_unavailable",
  })
  expect(
    resolve({
      method: "immediate_sme",
      useful_life_years: null,
      acquisition_cost_yen: 350000,
      acquired_on: "2029-03-20",
      service_started_on: "2029-04-02",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "fixed_asset_rule_unavailable" })
})

test("特例の上限は事業年度が1年未満なら月割りにし、記録済みと合わせて超えれば拒否する", () => {
  const year = new FixedAssetYearValue({ starts_on: "2027-04-01", ends_on: "2028-03-31" })
  const short = new FixedAssetYearValue({ starts_on: "2027-04-01", ends_on: "2027-08-31" })
  const rule = small("immediate_sme", 350000)
  const other = resolve({})
  if (rule instanceof ConflictError || other instanceof ConflictError) {
    throw new Error("no rule")
  }
  expect(rule.smeCapFor(short)).toBe(1250000)
  expect(rule.checkSmeCap(year, 2700000, 300000)).toBeNull()
  expect(rule.checkSmeCap(year, 2700001, 300000)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_sme_cap_exceeded",
  })
  expect(rule.checkSmeCap(short, 1000000, 300000)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_sme_cap_exceeded",
  })
  expect(other.checkSmeCap(year, 0, 1)).toMatchObject({
    constructor: ConflictError,
    code: "fixed_asset_rule_unavailable",
  })
})

test("1998年の切替では取得日だけから事業年度を推定しない", () => {
  for (const method of ["immediate", "lump_sum"] as const) {
    const date = "1998-05-01"
    expect(small(method, 90000, date)).toMatchObject({
      code: "fixed_asset_acquisition_fiscal_year_required",
    })
    expect(
      small(method, 90000, date, {
        acquisition_fiscal_year: { starts_on: "1998-01-01", ends_on: "1998-12-31" },
      }),
    ).toMatchObject({ code: "fixed_asset_rule_unavailable" })
    expect(
      small(method, 90000, date, {
        acquisition_fiscal_year: { starts_on: "1998-04-01", ends_on: "1999-03-31" },
      }),
    ).toMatchObject({ version: "small:1998-04-01" })
  }
})
