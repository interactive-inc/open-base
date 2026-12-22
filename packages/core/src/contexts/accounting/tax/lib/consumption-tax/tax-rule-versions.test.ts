import { expect, test } from "vitest"
import { TaxRateRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-rate.rule"
import { TaxDeductionRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction.rule"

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
  expect(contiguous(TaxRateRules.TAX_RATE_VERSIONS)).toBe(true)
  expect(contiguous(TaxDeductionRules.TAX_DEDUCTION_VERSIONS)).toBe(true)
  for (const version of [
    ...TaxRateRules.TAX_RATE_VERSIONS,
    ...TaxDeductionRules.TAX_DEDUCTION_VERSIONS,
    ...TaxDeductionRules.TAX_UNREGISTERED_CAP_VERSIONS,
  ]) {
    expect({
      id: version.id,
      basis: version.basis.length > 0,
      sources:
        version.sources.length > 0 && version.sources.every((url) => url.startsWith("https://")),
      reviewed: /^\d{4}-\d{2}-\d{2}$/.test(version.reviewed),
    }).toEqual({ id: version.id, basis: true, sources: true, reviewed: true })
  }
  expect(
    TaxDeductionRules.TAX_UNREGISTERED_CAP_VERSIONS.map((version) => version.periods_from),
  ).toEqual(TaxDeductionRules.TAX_UNREGISTERED_CAP_VERSIONS.map((version) => version.id).toSorted())
})

/**
 * 公開した版の値は変えない。税率を変えるときは新しい版を足し、前の版の終わりの日だけを決める。
 * この試験が落ちたら、計算済みの税額の根拠が変わっていないかを確かめる。
 */
test("公開した版の税率と割合を固定する", () => {
  expect(
    TaxRateRules.TAX_RATE_VERSIONS.map((version) => ({
      id: version.id,
      ends_on: version.ends_on,
      rates: Object.fromEntries(
        Object.entries(version.rates).map(([category, rate]) => [
          category,
          [
            rate.rate.numerator,
            rate.rate.denominator,
            rate.national.numerator,
            rate.national.denominator,
            rate.reduced,
          ],
        ]),
      ),
      transitional: version.transitional && {
        ...version.transitional.subscription,
        ...version.transitional.mail_order,
        category: version.transitional.category,
        rate: version.transitional.rate.rate.numerator,
      },
    })),
  ).toEqual([
    {
      id: "2019-10-01",
      ends_on: "2027-03-31",
      rates: {
        standard: [10, 100, 78, 1000, false],
        reduced_food: [8, 100, 624, 10000, true],
        reduced_newspaper: [8, 100, 624, 10000, true],
      },
      transitional: null,
    },
    {
      id: "2027-04-01",
      ends_on: "2029-03-31",
      rates: {
        standard: [10, 100, 78, 1000, false],
        reduced_food: [1, 100, 78, 10000, true],
        reduced_newspaper: [8, 100, 624, 10000, true],
      },
      transitional: {
        concluded_before: "2027-01-01",
        received_before: "2027-04-01",
        presented_before: "2027-01-01",
        applied_before: "2027-04-01",
        category: "reduced_food",
        rate: 8,
      },
    },
    {
      id: "2029-04-01",
      ends_on: null,
      rates: {
        standard: [10, 100, 78, 1000, false],
        reduced_food: [8, 100, 624, 10000, true],
        reduced_newspaper: [8, 100, 624, 10000, true],
      },
      transitional: null,
    },
  ])
  expect(
    TaxDeductionRules.TAX_DEDUCTION_VERSIONS.map((version) => [
      version.id,
      version.ends_on,
      version.unregistered_ratio.numerator,
      version.unregistered_ratio.denominator,
    ]),
  ).toEqual([
    ["2019-10-01", "2023-09-30", 100, 100],
    ["2023-10-01", "2026-09-30", 80, 100],
    ["2026-10-01", "2028-09-30", 70, 100],
    ["2028-10-01", "2030-09-30", 50, 100],
    ["2030-10-01", "2031-09-30", 30, 100],
    ["2031-10-01", null, 0, 100],
  ])
  expect(
    TaxDeductionRules.TAX_UNREGISTERED_CAP_VERSIONS.map((version) => [
      version.id,
      version.cap_inclusive_minor,
    ]),
  ).toEqual([
    ["2024-10-01", 1_000_000_000],
    ["2026-10-01", 100_000_000],
  ])
})
