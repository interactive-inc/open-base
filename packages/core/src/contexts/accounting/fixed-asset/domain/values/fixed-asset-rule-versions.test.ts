import { expect, test } from "vitest"
import { DepreciationRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-rule-version.value"
import { SmallAssetRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/small-asset-rule-version.value"
import { SmeAssetRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/sme-asset-rule-version.value"

const nextDay = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)

function contiguous(
  versions: readonly { id: string; starts_on: string; ends_on: string | null }[],
) {
  return versions.every((version, index) => {
    const next = versions[index + 1]
    return (
      version.id === version.starts_on &&
      (version.ends_on === null || version.starts_on <= version.ends_on) &&
      (next ? version.ends_on !== null && nextDay(version.ends_on) === next.starts_on : true)
    )
  })
}

test("規則の版は施行日の順に隙間なく続き、根拠と出典と確認日を持つ", () => {
  expect(contiguous(SmallAssetRuleVersionValue.all)).toBe(true)
  expect(contiguous(SmeAssetRuleVersionValue.all)).toBe(true)
  for (const method of ["straight_line", "declining_balance"]) {
    expect(
      contiguous(DepreciationRuleVersionValue.all.filter((item) => item.method === method)),
    ).toBe(true)
  }
  for (const version of [
    ...SmallAssetRuleVersionValue.all,
    ...SmeAssetRuleVersionValue.all,
    ...DepreciationRuleVersionValue.all,
  ]) {
    expect({
      id: version.id,
      basis: version.basis.length > 0,
      sources:
        version.sources.length > 0 && version.sources.every((url) => url.startsWith("https://")),
      reviewed: /^\d{4}-\d{2}-\d{2}$/.test(version.reviewed),
    }).toEqual({ id: version.id, basis: true, sources: true, reviewed: true })
  }
})

/**
 * 公開した版の値は変えない。改正は新しい版を足し、前の版の終わりの日だけを決める。
 * この試験が落ちたら、記録済みの償却の根拠が変わっていないかを確かめる。
 */
test("公開した版の上限と率を固定する", () => {
  expect(
    SmallAssetRuleVersionValue.all.map((version) => [
      version.id,
      version.ends_on,
      version.immediate_below_yen,
      version.lump_sum_below_yen,
      version.excludes_non_core_lending,
      version.confirmed,
    ]),
  ).toEqual([
    ["1998-04-01", "2022-03-31", 100000, 200000, false, false],
    ["2022-04-01", null, 100000, 200000, true, true],
  ])
  expect(
    SmeAssetRuleVersionValue.all.map((version) => [
      version.id,
      version.ends_on,
      version.below_yen,
      version.annual_cap_yen,
      version.excludes_non_core_lending,
      version.confirmed,
    ]),
  ).toEqual([
    ["2006-04-01", "2022-03-31", 300000, 3000000, false, true],
    ["2022-04-01", "2026-03-31", 300000, 3000000, true, true],
    ["2026-04-01", "2029-03-31", 400000, 3000000, true, true],
  ])
  const declining = DepreciationRuleVersionValue.all.find(
    (item) => item.method === "declining_balance",
  )
  expect(Object.keys(declining?.declining ?? {}).map(Number)).toEqual(
    Array.from({ length: 99 }, (_, index) => index + 2),
  )
  expect(declining?.declining[2]).toEqual({ rate: 1000, revised: null, guarantee: null })
  expect(declining?.declining[5]).toEqual({ rate: 400, revised: 500, guarantee: 10800 })
  expect(declining?.declining[10]).toEqual({ rate: 200, revised: 250, guarantee: 6552 })
  expect(declining?.declining[50]).toEqual({ rate: 40, revised: 42, guarantee: 1440 })
  expect(DepreciationRuleVersionValue.all.every((version) => version.residual_yen === 1)).toBe(true)
})

test("200%定率法の率は耐用年数で割った率の2倍で、改定償却率は率以上になる", () => {
  const declining = DepreciationRuleVersionValue.all.find(
    (item) => item.method === "declining_balance",
  )
  for (const [years, rate] of Object.entries(declining?.declining ?? {})) {
    expect(Math.abs(rate.rate - 2000 / Number(years))).toBeLessThan(1)
    if (rate.revised !== null) {
      expect(rate.revised).toBeGreaterThanOrEqual(rate.rate)
    }
  }
})

test("取得日で版を選び、期限を過ぎた特例には当てる版が無い", () => {
  expect(SmeAssetRuleVersionValue.on("2026-03-31")?.below_yen).toBe(300000)
  expect(SmeAssetRuleVersionValue.on("2026-04-01")?.below_yen).toBe(400000)
  expect(SmeAssetRuleVersionValue.on("2029-04-01")).toBeNull()
  expect(SmallAssetRuleVersionValue.on("1990-01-01")).toBeNull()
})
