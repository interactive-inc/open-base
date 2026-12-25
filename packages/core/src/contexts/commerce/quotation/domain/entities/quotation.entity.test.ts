import { expect, test } from "vitest"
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
