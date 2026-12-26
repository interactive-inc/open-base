import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"

/** 省ける項目が無かったころに保存した、提出した版の文字列。 */
const stored =
  '{"id":"00000000-0000-4000-8000-000000000001","expected_revision":1,"name":"Offer","opportunity_id":"00000000-0000-4000-8000-000000000002","customer_id":"00000000-0000-4000-8000-000000000003","customer_revision":4,"customer_name":"Buyer","currency":"JPY","valid_through":"2099-01-01","lines":[{"offering_id":"00000000-0000-4000-8000-000000000005","offering_revision":6,"offering_name":"Example service","quantity":2,"unit_minor":100,"discount_minor":10}],"total_minor":190,"terms":"One delivery","status":"submitted","reason":"Submit"}'

test("これまでに提出した見積を読み直しても、承認に回した本文は一文字も変わらない", () => {
  const quotation = new QuotationEntity({ version: new QuotationChangeValue(JSON.parse(stored)) })
  expect(quotation.approvalPayload).toEqual({
    quotation_id: "00000000-0000-4000-8000-000000000001",
    quotation_revision: 2,
    quotation_terms:
      '{"name":"Offer","opportunity_id":"00000000-0000-4000-8000-000000000002","customer_id":"00000000-0000-4000-8000-000000000003","customer_revision":4,"customer_name":"Buyer","currency":"JPY","valid_through":"2099-01-01","lines":[{"offering_id":"00000000-0000-4000-8000-000000000005","offering_revision":6,"offering_name":"Example service","quantity":2,"unit_minor":100,"discount_minor":10}],"total_minor":190,"terms":"One delivery"}',
    currency: "JPY",
    total_minor: 190,
  })
})

test("後から足した項目は、書いたものだけを、決まった順番で承認に回す本文に入れる", () => {
  const terms =
    '{"name":"Offer","number":"Q-001","opportunity_id":"00000000-0000-4000-8000-000000000002","customer_id":"00000000-0000-4000-8000-000000000003","customer_revision":4,"customer_name":"Buyer","recipient_person_id":"00000000-0000-4000-8000-000000000007","currency":"JPY","price_list_id":"00000000-0000-4000-8000-000000000008","issued_on":"2098-12-01","valid_through":"2099-01-01","term_months":12,"lines":[{"offering_id":"00000000-0000-4000-8000-000000000005","offering_revision":6,"offering_name":"Example service","plan_id":"00000000-0000-4000-8000-000000000009","quantity":2,"list_unit_minor":120,"unit_minor":100,"discount_minor":10}],"total_minor":190,"discount_reason":"Annual contract","terms":"One delivery"}'
  const version = new QuotationChangeValue({ ...JSON.parse(stored), ...JSON.parse(terms) })
  expect(new QuotationEntity({ version }).approvalPayload?.quotation_terms).toBe(terms)
})

test("番号は後の版で付けられ、付けた後の版では変えることも外すこともできない", () => {
  const next = (previous: QuotationEntity, change: { number?: string; status?: "submitted" }) =>
    previous.change(
      new QuotationChangeValue({
        ...JSON.parse(stored),
        expected_revision: previous.revision,
        status: "draft",
        ...change,
      }),
    )
  const accepted = (result: ReturnType<typeof next>) => {
    if (result instanceof ConflictError) {
      throw result
    }
    return result
  }
  const unnumbered = new QuotationEntity({ version: new QuotationChangeValue(JSON.parse(stored)) })
  const numbered = accepted(next(unnumbered, { number: "Q-001" }))
  for (const change of [{ number: "Q-002" }, {}]) {
    expect(next(numbered, change)).toMatchObject({ code: "invalid_quotation_transition" })
  }
  const submitted = accepted(next(numbered, { number: "Q-001", status: "submitted" }))
  expect(accepted(next(submitted, { number: "Q-001" })).version.number).toBe("Q-001")
})
