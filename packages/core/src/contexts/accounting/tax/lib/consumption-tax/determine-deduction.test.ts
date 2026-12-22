import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { TaxDeductionCalculator } from "@open-base/core/accounting/tax/lib/consumption-tax/determine-deduction"
import {
  type TaxDeductionInput,
  taxDeductionInputRules,
} from "@open-base/core/accounting/tax/lib/consumption-tax/tax-deduction-input-rules"

const purchase = (overrides: Partial<TaxDeductionInput> = {}): TaxDeductionInput => ({
  category: "standard",
  taxed_on: "2027-04-01",
  inclusive_minor: 11000,
  supplier: "unregistered",
  records_kept: true,
  period: { starts_on: "2027-04-01", prior_inclusive_minor: 0 },
  ...overrides,
})
const ratioOn = (taxed_on: string) => {
  const result = TaxDeductionCalculator.determineDeduction(
    purchase({ taxed_on, period: { starts_on: "2019-04-01", prior_inclusive_minor: 0 } }),
  )
  if (result instanceof ApplicationError) {
    return result
  }
  return [result.rule_version, result.portions[0]?.ratio.numerator]
}

test("登録の無い相手からの仕入の割合を、各切替日の前日と当日で切り替える", () => {
  expect(ratioOn("2019-10-01")).toEqual(["2019-10-01", 100])
  expect(ratioOn("2023-09-30")).toEqual(["2019-10-01", 100])
  expect(ratioOn("2023-10-01")).toEqual(["2023-10-01", 80])
  expect(ratioOn("2026-09-30")).toEqual(["2023-10-01", 80])
  expect(ratioOn("2026-10-01")).toEqual(["2026-10-01", 70])
  expect(ratioOn("2028-09-30")).toEqual(["2026-10-01", 70])
  expect(ratioOn("2028-10-01")).toEqual(["2028-10-01", 50])
  expect(ratioOn("2030-09-30")).toEqual(["2028-10-01", 50])
  expect(ratioOn("2030-10-01")).toEqual(["2030-10-01", 30])
  expect(ratioOn("2031-09-30")).toEqual(["2030-10-01", 30])
  expect(ratioOn("2031-10-01")).toEqual(["2031-10-01", 0])
  expect(ratioOn("2019-09-30")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_rule_unavailable",
  })
})

test("登録のある相手は全額を控除し、課税期間の上限を当てない", () => {
  expect(
    TaxDeductionCalculator.determineDeduction(
      purchase({
        supplier: "registered",
        period: { starts_on: "2027-04-01", prior_inclusive_minor: 500_000_000 },
      }),
    ),
  ).toEqual({
    rule_version: "2026-10-01",
    cap_version: null,
    reason: "registered",
    portions: [{ inclusive_minor: 11000, ratio: { numerator: 1, denominator: 1 } }],
  })
})

test("帳簿と請求書等を保存しない仕入と、課税でない仕入は控除しない", () => {
  for (const input of [
    purchase({ supplier: "registered", period: null, records_kept: false }),
    purchase({ records_kept: false }),
  ]) {
    expect(TaxDeductionCalculator.determineDeduction(input)).toMatchObject({
      reason: "records_missing",
      portions: [{ inclusive_minor: 11000, ratio: { numerator: 0, denominator: 1 } }],
    })
  }
  for (const category of ["exempt", "out_of_scope", "zero_rated"] as const) {
    expect(TaxDeductionCalculator.determineDeduction(purchase({ category }))).toMatchObject({
      reason: "not_taxable",
      portions: [{ ratio: { numerator: 0 } }],
    })
  }
})

test("2026年10月1日以後に始まる課税期間は、一つの相手から年1億円を超えた部分に割合を当てない", () => {
  const capped = (starts_on: string, prior: number, amount = 20_000) =>
    TaxDeductionCalculator.determineDeduction(
      purchase({ inclusive_minor: amount, period: { starts_on, prior_inclusive_minor: prior } }),
    )
  expect(capped("2026-10-01", 99_990_000)).toEqual({
    rule_version: "2026-10-01",
    cap_version: "2026-10-01",
    reason: "unregistered",
    portions: [
      { inclusive_minor: 10_000, ratio: { numerator: 70, denominator: 100 } },
      { inclusive_minor: 10_000, ratio: { numerator: 0, denominator: 1 } },
    ],
  })
  expect(capped("2026-10-01", 99_980_000)).toMatchObject({
    portions: [{ inclusive_minor: 20_000, ratio: { numerator: 70 } }],
  })
  expect(capped("2026-10-01", 100_000_000)).toMatchObject({
    portions: [{ inclusive_minor: 20_000, ratio: { numerator: 0 } }],
  })
  // 2026年9月30日以前に始まった課税期間は前の版の10億円で数える。
  expect(capped("2026-09-30", 99_990_000)).toMatchObject({
    cap_version: "2024-10-01",
    portions: [{ inclusive_minor: 20_000, ratio: { numerator: 70 } }],
  })
  expect(capped("2026-09-30", 999_990_000)).toMatchObject({
    portions: [{ inclusive_minor: 10_000 }, { inclusive_minor: 10_000, ratio: { numerator: 0 } }],
  })
  expect(capped("2024-09-30", 999_990_000)).toMatchObject({
    cap_version: null,
    portions: [{ inclusive_minor: 20_000, ratio: { numerator: 70 } }],
  })
  expect(capped("2026-10-01", 100_000_000, 0)).toMatchObject({
    portions: [{ inclusive_minor: 0, ratio: { numerator: 70 } }],
  })
})

test("登録の無い相手は課税期間が要り、取引の日付より後に始まる課税期間は受けない", () => {
  expect(
    taxDeductionInputRules.taxDeductionInputSchema.safeParse(purchase({ period: null })).success,
  ).toBe(false)
  expect(
    taxDeductionInputRules.taxDeductionInputSchema.safeParse(
      purchase({ period: { starts_on: "2027-04-02", prior_inclusive_minor: 0 } }),
    ).success,
  ).toBe(false)
  expect(
    taxDeductionInputRules.taxDeductionInputSchema.safeParse(
      purchase({ supplier: "registered", period: null }),
    ).success,
  ).toBe(true)
})
