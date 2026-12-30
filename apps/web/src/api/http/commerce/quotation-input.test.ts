import { expect, test } from "vitest"
import { quotationInputSchema } from "@/api/http/commerce/quotation-input"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import { OrderAgreementValue } from "@open-base/core/commerce/order/domain/values/order-agreement.value"

const line = {
  offering_id: "00000000-0000-4000-8000-000000000001",
  offering_revision: 1,
  offering_name: "Service",
  quantity: 2,
  unit_minor: 100,
  discount_minor: 10,
}

const terms = {
  name: "Offer",
  opportunity_id: "00000000-0000-4000-8000-000000000002",
  customer_id: "00000000-0000-4000-8000-000000000003",
  customer_revision: 1,
  customer_name: "Buyer",
  currency: "JPY",
  valid_through: "2099-01-01",
  terms: "One delivery",
}

const submission = {
  id: "00000000-0000-4000-8000-000000000004",
  expected_revision: 0,
  status: "draft" as const,
  reason: "Create",
}

const limit = Number.MAX_SAFE_INTEGER
const maximum = { ...line, quantity: 1, unit_minor: limit, discount_minor: 0 }

test.each([
  { lines: [line, { ...line, discount_minor: 200 }], total_minor: 190 },
  { lines: [maximum, { ...maximum, discount_minor: limit }], total_minor: limit },
])("見積の入力、保存、受注のいずれも各明細の値引き後に合計する ($total_minor)", (amounts) => {
  const agreement = { ...terms, ...amounts }
  const quotation = { ...submission, ...agreement }
  expect(quotationInputSchema.parse(quotation)).toEqual(quotation)
  expect(new QuotationChangeValue(quotation).total_minor).toBe(amounts.total_minor)
  expect(new OrderAgreementValue(agreement).total_minor).toBe(amounts.total_minor)
})

test.each([
  { lines: [{ ...line, discount_minor: 201 }, line], total_minor: 189 },
  { lines: [{ ...maximum, quantity: 2, discount_minor: limit }], total_minor: limit },
  { lines: [line, line], total_minor: 379 },
  { lines: [maximum, line], total_minor: limit + 190 },
])(
  "見積の入力、保存、受注のいずれも値引き超過・桁あふれ・合計違いを断る ($total_minor)",
  (amounts) => {
    const agreement = { ...terms, ...amounts }
    const quotation = { ...submission, ...agreement }
    expect(quotationInputSchema.safeParse(quotation).success).toBe(false)
    expect(() => new QuotationChangeValue(quotation)).toThrow()
    expect(() => new OrderAgreementValue(agreement)).toThrow()
  },
)

test.each([
  { field: "quantity", value: 0, total: 0 },
  { field: "discount_minor", value: -1, total: 201 },
])("項目の誤りだけなら、明細全体のエラーを重ねない ($field)", ({ field, value, total }) => {
  const result = quotationInputSchema.safeParse({
    ...submission,
    ...terms,
    lines: [{ ...line, discount_minor: 0, [field]: value }],
    total_minor: total,
  })
  expect(result.error?.issues.map((issue) => issue.path)).toEqual([["lines", 0, field]])
})
