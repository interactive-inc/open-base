import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { TaxInvoiceValue } from "@open-base/core/accounting/tax/domain/values/tax-invoice.value"

type InvoiceFields = ConstructorParameters<typeof TaxInvoiceValue>[0]
type LineFields = InvoiceFields["lines"][number]

const line = (overrides: Partial<LineFields> = {}): LineFields => ({
  category: "standard",
  amount_minor: 1000,
  taxed_on: "2027-04-01",
  date_basis: "delivery",
  transitional: null,
  ...overrides,
})
const invoice = (lines: LineFields[], overrides: Partial<InvoiceFields> = {}) =>
  new TaxInvoiceValue({
    currency: "JPY",
    price_basis: "exclusive",
    rounding: "floor",
    lines,
    ...overrides,
  })
function calculate(lines: LineFields[], overrides: Partial<InvoiceFields> = {}) {
  const result = invoice(lines, overrides).calculate()
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}
const percents = (lines: LineFields[]) =>
  calculate(lines).groups.map((group) => [group.rate_percent, group.tax_minor])

test("端数は税率ごとに一回だけ処理し、明細ごとに丸めて足さない", () => {
  const lines = [
    line({ amount_minor: 105 }),
    line({ amount_minor: 105 }),
    line({ amount_minor: 105 }),
  ]
  // 明細ごとに切り捨てると10円の三つで30円になるが、合計315円の10%を一回切り捨てて31円にする。
  expect(calculate(lines)).toMatchObject({
    groups: [{ kind: "taxable", rate_percent: 10, consideration_minor: 315, tax_minor: 31 }],
    consideration_minor: 315,
    tax_minor: 31,
    total_minor: 346,
  })
})

test("切り捨て、切り上げ、四捨五入を選べ、1%の税額が0円になる請求書も0円と示す", () => {
  const food = (amount_minor: number) => [line({ category: "reduced_food", amount_minor })]
  const tax = (amount: number, rounding: InvoiceFields["rounding"]) =>
    calculate(food(amount), { rounding }).tax_minor
  expect([tax(50, "floor"), tax(50, "ceil"), tax(50, "half_up")]).toEqual([0, 1, 1])
  expect([tax(49, "floor"), tax(49, "ceil"), tax(49, "half_up")]).toEqual([0, 1, 0])
  expect([tax(150, "floor"), tax(150, "half_up")]).toEqual([1, 2])
  expect(calculate(food(10)).groups).toMatchObject([{ rate_percent: 1, tax_minor: 0 }])
})

test("請求期間が切替日をまたぐと、一枚に10%、8%、1%を分けて並べる", () => {
  const result = calculate([
    line({ category: "reduced_food", amount_minor: 1000, taxed_on: "2027-03-31" }),
    line({ category: "reduced_food", amount_minor: 2000, taxed_on: "2027-04-01" }),
    line({ category: "standard", amount_minor: 3000, taxed_on: "2027-03-31" }),
    line({ category: "standard", amount_minor: 4000, taxed_on: "2027-04-01" }),
    line({ category: "reduced_newspaper", amount_minor: 500, taxed_on: "2027-04-02" }),
  ])
  expect(result.groups).toEqual([
    {
      kind: "taxable",
      reduced: false,
      rate: { numerator: 10, denominator: 100 },
      rate_percent: 10,
      national_rate: { numerator: 78, denominator: 1000 },
      consideration_minor: 7000,
      tax_minor: 700,
      total_minor: 7700,
      lines: [2, 3],
    },
    {
      kind: "taxable",
      reduced: true,
      rate: { numerator: 8, denominator: 100 },
      rate_percent: 8,
      national_rate: { numerator: 624, denominator: 10000 },
      consideration_minor: 1500,
      tax_minor: 120,
      total_minor: 1620,
      lines: [0, 4],
    },
    {
      kind: "taxable",
      reduced: true,
      rate: { numerator: 1, denominator: 100 },
      rate_percent: 1,
      national_rate: { numerator: 78, denominator: 10000 },
      consideration_minor: 2000,
      tax_minor: 20,
      total_minor: 2020,
      lines: [1],
    },
  ])
  expect(result.rule_versions).toEqual(["2019-10-01", "2027-04-01"])
  expect(result.lines.map((item) => [item.index, item.rule_version, item.rate])).toEqual([
    [0, "2019-10-01", { numerator: 8, denominator: 100 }],
    [1, "2027-04-01", { numerator: 1, denominator: 100 }],
    [2, "2019-10-01", { numerator: 10, denominator: 100 }],
    [3, "2027-04-01", { numerator: 10, denominator: 100 }],
    [4, "2027-04-01", { numerator: 8, denominator: 100 }],
  ])
})

test("飲食料品の税率を、引下げの初日と最終日と8%に戻る日で切り替える", () => {
  const food = (taxed_on: string) => [line({ category: "reduced_food", taxed_on })]
  expect(percents(food("2019-10-01"))).toEqual([[8, 80]])
  expect(percents(food("2027-03-31"))).toEqual([[8, 80]])
  expect(percents(food("2027-04-01"))).toEqual([[1, 10]])
  expect(percents(food("2029-03-31"))).toEqual([[1, 10]])
  expect(percents(food("2029-04-01"))).toEqual([[8, 80]])
  for (const taxed_on of ["2027-03-31", "2027-04-01", "2029-04-01"]) {
    expect(percents([line({ taxed_on })])).toEqual([[10, 100]])
    expect(percents([line({ category: "reduced_newspaper", taxed_on })])).toEqual([[8, 80]])
  }
})

test("税込の金額は税率ごとの合計から割り戻し、1%は101分の1を有理数で求める", () => {
  const inclusive = (lines: LineFields[], rounding: InvoiceFields["rounding"] = "floor") =>
    calculate(lines, { price_basis: "inclusive", rounding }).groups.map((group) => [
      group.consideration_minor,
      group.tax_minor,
      group.total_minor,
    ])
  expect(inclusive([line({ amount_minor: 1100 })])).toEqual([[1000, 100, 1100]])
  expect(
    inclusive([line({ category: "reduced_food", amount_minor: 1080, taxed_on: "2027-03-31" })]),
  ).toEqual([[1000, 80, 1080]])
  expect(inclusive([line({ category: "reduced_food", amount_minor: 1010 })])).toEqual([
    [1000, 10, 1010],
  ])
  expect(inclusive([line({ category: "reduced_food", amount_minor: 1000 })])).toEqual([
    [991, 9, 1000],
  ])
  expect(inclusive([line({ category: "reduced_food", amount_minor: 1000 })], "half_up")).toEqual([
    [990, 10, 1000],
  ])
  // 205,737円は101で割り切れる。浮動小数点で0.01を掛けて1.01で割ると2,036円に切り捨ててしまう。
  expect(inclusive([line({ category: "reduced_food", amount_minor: 205_737 })])).toEqual([
    [203_700, 2037, 205_737],
  ])
})

test("返品と値引きは元の販売の日の税率で計算する", () => {
  const sold = line({ category: "reduced_food", amount_minor: 3000, taxed_on: "2027-03-15" })
  const returned = { ...sold, date_basis: "original_sale" as const }
  expect(calculate([returned])).toMatchObject({
    groups: [{ rate_percent: 8, tax_minor: 240 }],
    lines: [{ date_basis: "original_sale", taxed_on: "2027-03-15", rule_version: "2019-10-01" }],
  })
})

test("指定日より前の定期供給の契約で、施行日より前に受け取った代金は8%のまま残す", () => {
  const subscription = (concluded_on: string, received_on: string, taxed_on = "2027-05-01") =>
    invoice([
      line({
        category: "reduced_food",
        taxed_on,
        transitional: { type: "subscription", concluded_on, received_on },
      }),
    ]).calculate()
  expect(subscription("2026-12-31", "2027-03-31")).toMatchObject({
    groups: [{ reduced: true, rate_percent: 8, tax_minor: 80 }],
    lines: [
      {
        transitional: {
          type: "subscription",
          concluded_on: "2026-12-31",
          received_on: "2027-03-31",
        },
        rule_version: "2027-04-01",
      },
    ],
  })
  expect(subscription("2027-01-01", "2027-03-31")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
  expect(subscription("2026-12-31", "2027-04-01")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
  expect(subscription("2026-12-31", "2027-03-31", "2027-03-31")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
  expect(subscription("2026-12-31", "2027-03-31", "2029-04-01")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
})

test("指定日より前に条件を示した通信販売で、施行日より前に申し込まれたものは8%のまま残す", () => {
  const mail = (
    presented_on: string,
    applied_on: string,
    category: LineFields["category"] = "reduced_food",
  ) =>
    invoice([
      line({ category, transitional: { type: "mail_order", presented_on, applied_on } }),
    ]).calculate()
  expect(mail("2026-12-31", "2027-03-31")).toMatchObject({ groups: [{ rate_percent: 8 }] })
  expect(mail("2027-01-01", "2027-03-31")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
  expect(mail("2026-12-31", "2027-04-01")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
  expect(mail("2026-12-31", "2027-03-31", "standard")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
  expect(mail("2026-12-31", "2027-03-31", "reduced_newspaper")).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_transitional_not_applicable",
  })
})

test("通販の準備完了・提示・申込の順序と期限を検査し、証拠の版を明細に残す", () => {
  const claim = {
    type: "mail_order" as const,
    prepared_on: "2026-12-25",
    preparation_evidence: "print-v1",
    presented_on: "2027-01-05",
    presentation_evidence: "catalog-v3",
    applied_on: "2027-03-01",
  }
  const sale = line({ category: "reduced_food", amount_minor: 10000, transitional: claim })
  expect(calculate([sale])).toMatchObject({
    tax_minor: 800,
    lines: [{ transitional: claim, rule_version: "2027-04-01" }],
  })
  expect(calculate([{ ...sale, transitional: null }])).toMatchObject({ tax_minor: 100 })
  for (const change of [
    { prepared_on: "2027-01-01" },
    { presented_on: "2026-12-24" },
    { applied_on: "2027-01-04" },
    { applied_on: "2027-04-01" },
    { prepared_on: undefined, presented_on: "2026-12-31" },
  ]) {
    expect(invoice([{ ...sale, transitional: { ...claim, ...change } }]).calculate()).toMatchObject(
      { code: "tax_transitional_not_applicable" },
    )
  }
})

test("経過措置の8%と通常の軽減税率8%は、同じ8%の組で一回だけ端数を処理する", () => {
  const result = calculate([
    line({ category: "reduced_newspaper", amount_minor: 105 }),
    line({
      category: "reduced_food",
      amount_minor: 105,
      transitional: { type: "subscription", concluded_on: "2026-06-01", received_on: "2027-02-01" },
    }),
  ])
  expect(result.groups).toMatchObject([
    { rate_percent: 8, consideration_minor: 210, tax_minor: 16 },
  ])
})

test("規則の版が無い日付の明細は計算せず、最初の版の初日から計算する", () => {
  expect(invoice([line({ taxed_on: "2019-09-30" })]).calculate()).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_rule_unavailable",
  })
  expect(invoice([line({ category: "exempt", taxed_on: "2019-09-30" })]).calculate()).toMatchObject(
    { constructor: UnprocessableError, code: "tax_rule_unavailable" },
  )
  expect(percents([line({ taxed_on: "2019-10-01" })])).toEqual([[10, 100]])
})

test("免税、非課税、不課税は区分ごとに対価だけを合計し、税額を0円にする", () => {
  const result = calculate([
    line({ category: "out_of_scope", amount_minor: 300 }),
    line({ category: "exempt", amount_minor: 200 }),
    line({ category: "zero_rated", amount_minor: 100 }),
    line({ amount_minor: 1000 }),
  ])
  expect(
    result.groups.map((group) => [group.kind, group.rate, group.tax_minor, group.total_minor]),
  ).toEqual([
    ["taxable", { numerator: 10, denominator: 100 }, 100, 1100],
    ["zero_rated", null, 0, 100],
    ["exempt", null, 0, 200],
    ["out_of_scope", null, 0, 300],
  ])
  expect(result).toMatchObject({ consideration_minor: 1600, tax_minor: 100, total_minor: 1700 })
})

test("値引きは同じ税率の合計から差し引き、合計が負になる請求書は返還の請求書に分けさせる", () => {
  expect(percents([line({ amount_minor: 1000 }), line({ amount_minor: -300 })])).toEqual([[10, 70]])
  expect(
    invoice([line({ amount_minor: 100 }), line({ amount_minor: -300 })]).calculate(),
  ).toMatchObject({ constructor: UnprocessableError, code: "tax_group_negative" })
})

test("安全に表せない金額になる請求書は計算しない", () => {
  const max = Number.MAX_SAFE_INTEGER
  expect(invoice([line({ amount_minor: max })]).calculate()).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_amount_out_of_range",
  })
  expect(
    invoice([
      line({ category: "exempt", amount_minor: max }),
      line({ category: "exempt", amount_minor: 1 }),
    ]).calculate(),
  ).toMatchObject({ constructor: UnprocessableError, code: "tax_amount_out_of_range" })
})
