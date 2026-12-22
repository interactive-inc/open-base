import { expect, test } from "vitest"
import { inventoryOnHandQuerySchema } from "@open-base/core/commerce/inventory/interface/queries/inventory-on-hand.schema"
import { inventoryValuationQuerySchema } from "@open-base/core/commerce/inventory/interface/queries/inventory-valuation.schema"

const item = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

test("在庫照会は小文字の識別子を受け付け、不正な日付や余分な項目を拒否する", () => {
  const query = { as_of: "2028-02-29", item_id: item, location_id: item }
  expect(
    inventoryOnHandQuerySchema.safeParse({ ...query, item_id: item.toUpperCase() }).success,
  ).toBe(false)
  expect(inventoryOnHandQuerySchema.parse(query)).toEqual({
    as_of: query.as_of,
    item_id: item,
    location_id: item,
  })
  expect(inventoryOnHandQuerySchema.safeParse({ ...query, as_of: "2027-02-29" }).success).toBe(
    false,
  )
  expect(inventoryOnHandQuerySchema.safeParse({ ...query, offset: 1 }).success).toBe(false)
})

test("評価日より後の期首や負の期首金額を拒否する", () => {
  const query = {
    item_id: item,
    as_of: "2027-01-01",
    period_starts_on: "2027-01-01",
    opening_amount_yen: 0,
  }
  expect(inventoryValuationQuerySchema.parse(query).item_id).toBe(item)
  expect(
    inventoryValuationQuerySchema.safeParse({ ...query, period_starts_on: "2027-01-02" }).success,
  ).toBe(false)
  expect(
    inventoryValuationQuerySchema.safeParse({ ...query, opening_amount_yen: -1 }).success,
  ).toBe(false)
})
