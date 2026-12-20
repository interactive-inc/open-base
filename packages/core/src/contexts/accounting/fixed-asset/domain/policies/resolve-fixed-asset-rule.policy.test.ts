import { expect, test } from "vitest"
import {
  resolveFixedAssetRule,
  straightLineRate,
} from "@open-base/core/accounting/fixed-asset/domain/policies/resolve-fixed-asset-rule.policy"
import {
  checkSmeCap,
  smeCapOf,
} from "@open-base/core/accounting/fixed-asset/domain/policies/check-sme-cap.policy"
import type { FixedAssetContent } from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import { assetOf } from "@open-base/core/accounting/fixed-asset/domain/fixed-asset.test-support"

const contentOf = (extra: Partial<FixedAssetContent>) => assetOf(extra) as FixedAssetContent
const small = (
  method: "immediate" | "lump_sum" | "immediate_sme",
  cost: number,
  on = "2027-05-01",
  extra: Partial<FixedAssetContent> = {},
) =>
  resolveFixedAssetRule(
    contentOf({
      method,
      useful_life_years: null,
      acquisition_cost_yen: cost,
      acquired_on: on,
      service_started_on: on,
      ...extra,
    }),
  )

test("定額法の率は耐用年数から導き、備忘価額は1円にする", () => {
  expect(straightLineRate(5)).toBe(200)
  expect(straightLineRate(3)).toBe(334)
  expect(straightLineRate(7)).toBe(143)
  expect(resolveFixedAssetRule(contentOf({}))).toEqual({
    version: "straight_line:2007-04-01",
    residual_yen: 1,
    rates: { rate: 200, revised: null, guarantee: null },
    sme_annual_cap_yen: null,
  })
})

test("200%定率法は耐用年数省令の別表第十の率を当てる", () => {
  expect(
    resolveFixedAssetRule(contentOf({ method: "declining_balance", useful_life_years: 21 })),
  ).toMatchObject({ rates: { rate: 95, revised: 100, guarantee: 3335 } })
  expect(
    resolveFixedAssetRule(contentOf({ method: "declining_balance", useful_life_years: 100 })),
  ).toMatchObject({ rates: { rate: 20, revised: 20, guarantee: 742 } })
})

test("版より前に取得した資産には率を当てない", () => {
  expect(
    resolveFixedAssetRule(
      contentOf({
        method: "declining_balance",
        acquired_on: "2012-03-31",
        service_started_on: "2012-04-01",
      }),
    ),
  ).toBe("fixed_asset_rule_unavailable")
})

test("少額の資産と一括償却資産は取得価額の上限未満に限り、備忘価額を残さない", () => {
  expect(small("immediate", 99999)).toMatchObject({ version: "small:2022-04-01", residual_yen: 0 })
  expect(small("immediate", 100000)).toBe("fixed_asset_cost_out_of_range")
  expect(small("lump_sum", 199999)).toMatchObject({ residual_yen: 0 })
  expect(small("lump_sum", 200000)).toBe("fixed_asset_cost_out_of_range")
})

test("2022年4月1日以後に取得し主要な事業でない貸付けに使う資産は、少額の資産、一括償却資産、特例にしない", () => {
  const lent = { non_core_lending: true } as const
  expect(small("immediate", 50000, "2022-04-01", lent)).toBe("fixed_asset_lending_excluded")
  expect(small("lump_sum", 150000, "2027-05-01", lent)).toBe("fixed_asset_lending_excluded")
  expect(small("immediate_sme", 350000, "2027-05-01", lent)).toBe("fixed_asset_lending_excluded")
  expect(small("immediate_sme", 250000, "2022-04-01", lent)).toBe("fixed_asset_lending_excluded")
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
  expect(resolveFixedAssetRule(contentOf({ ...lent, acquired_on: "2027-05-01" }))).toMatchObject({
    version: "straight_line:2007-04-01",
  })
})

test("特例は少額の資産の上限以上で版の上限未満に限り、期限を過ぎて供用した資産には当てない", () => {
  expect(small("immediate_sme", 399999)).toMatchObject({
    version: "sme:2026-04-01",
    sme_annual_cap_yen: 3000000,
  })
  expect(small("immediate_sme", 400000)).toBe("fixed_asset_cost_out_of_range")
  expect(small("immediate_sme", 99999)).toBe("fixed_asset_cost_out_of_range")
  expect(small("immediate_sme", 350000, "2025-05-01")).toBe("fixed_asset_cost_out_of_range")
  expect(small("immediate_sme", 350000, "2029-04-01")).toBe("fixed_asset_rule_unavailable")
  expect(
    resolveFixedAssetRule(
      contentOf({
        method: "immediate_sme",
        useful_life_years: null,
        acquisition_cost_yen: 350000,
        acquired_on: "2029-03-20",
        service_started_on: "2029-04-02",
      }),
    ),
  ).toBe("fixed_asset_rule_unavailable")
})

test("特例の上限は事業年度が1年未満なら月割りにし、記録済みと合わせて超えれば拒否する", () => {
  const year = { starts_on: "2027-04-01", ends_on: "2028-03-31" }
  const short = { starts_on: "2027-04-01", ends_on: "2027-08-31" }
  expect(smeCapOf(3000000, short)).toBe(1250000)
  const rule = { sme_annual_cap_yen: 3000000 }
  expect(checkSmeCap(rule, year, 2700000, 300000)).toBeNull()
  expect(checkSmeCap(rule, year, 2700001, 300000)).toBe("fixed_asset_sme_cap_exceeded")
  expect(checkSmeCap(rule, short, 1000000, 300000)).toBe("fixed_asset_sme_cap_exceeded")
  expect(checkSmeCap({ sme_annual_cap_yen: null }, year, 0, 1)).toBe("fixed_asset_rule_unavailable")
})
