import { expect, test } from "vitest"
import { inventoryOnHandQuerySchema } from "@/api/http/commerce/inventory-on-hand-query"
import { inventoryValuationQuerySchema } from "@/api/http/commerce/inventory-valuation-query"

const item = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

test("在庫照会は小文字の識別子を受け付け、不正な日付や余分な項目を拒否する", () => {
  const query = { as_of: "2028-02-29", item_id: item, location_id: item }
  const accepts = (value: unknown) => inventoryOnHandQuerySchema.safeParse(value).success
  expect(inventoryOnHandQuerySchema.parse(query)).toEqual(query)
  expect(accepts({ ...query, item_id: item.toUpperCase() })).toBe(false)
  expect(accepts({ ...query, as_of: "2027-02-29" })).toBe(false)
  expect(accepts({ ...query, offset: 1 })).toBe(false)
})

test("評価日より後の期首や負の期首金額を拒否する", () => {
  const query = {
    item_id: item,
    as_of: "2027-01-01",
    period_starts_on: "2027-01-01",
    opening_amount_yen: "0",
  }
  const accepts = (value: unknown) => inventoryValuationQuerySchema.safeParse(value).success
  expect(inventoryValuationQuerySchema.parse(query).opening_amount_yen).toBe(0)
  expect(accepts({ ...query, period_starts_on: "2027-01-02" })).toBe(false)
  expect(accepts({ ...query, opening_amount_yen: "-1" })).toBe(false)
})
