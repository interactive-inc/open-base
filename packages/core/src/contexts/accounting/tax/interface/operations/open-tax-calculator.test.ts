import { UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"

const calculator = new TaxCalculator()

test("他のcontextから渡された入力を検証してから計算し、形の違う入力は計算しない", () => {
  const invoice = {
    currency: "JPY",
    price_basis: "exclusive",
    rounding: "floor",
    lines: [
      {
        category: "reduced_food",
        amount_minor: 1000,
        taxed_on: "2027-04-01",
        date_basis: "delivery",
        transitional: null,
      },
    ],
  }
  expect(calculator.invoice(invoice)).toMatchObject({
    tax_minor: 10,
    rule_versions: ["2027-04-01"],
  })
  expect(calculator.invoice({ ...invoice, currency: "USD" })).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_input_invalid",
  })
  expect(calculator.invoice({ ...invoice, lines: [] })).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_input_invalid",
  })
  expect(
    calculator.invoice({ ...invoice, lines: [{ ...invoice.lines[0], amount_minor: 1.5 }] }),
  ).toMatchObject({ constructor: UnprocessableError, code: "tax_input_invalid" })
  expect(calculator.invoice({ ...invoice, rounding: undefined })).toMatchObject({
    constructor: UnprocessableError,
    code: "tax_input_invalid",
  })
  expect(
    calculator.deduction({
      category: "standard",
      taxed_on: "2027-04-01",
      inclusive_minor: 11000,
      supplier: "unregistered",
      records_kept: true,
      period: null,
    }),
  ).toMatchObject({ constructor: UnprocessableError, code: "tax_input_invalid" })
})

test("取引の日付と課税期間の初日で選んだ規則の版を返し、版の無い日はnullにする", () => {
  expect(calculator.rules("2027-04-01", "2026-04-01")).toMatchObject({
    rate: { id: "2027-04-01" },
    deduction: { id: "2026-10-01" },
    cap: { id: "2024-10-01" },
  })
  expect(calculator.rules("2019-09-30")).toEqual({ rate: null, deduction: null, cap: null })
})
