import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryValuationCalculator } from "@open-base/core/commerce/inventory/lib/valuation/compute-inventory-valuation"
import {
  adjustmentOf,
  issueOf,
  itemOf,
  locationOf,
  receiptOf,
  transferOf,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"
import { inventoryLedgerRules } from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

const item = itemOf()
const main = locationOf()
const shop = locationOf()
const at = (second: number) => `2027-01-01T00:00:${String(second).padStart(2, "0")}.000Z`

const ledger = [
  ...inventoryLedgerRules.entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10, unit_cost_yen: 100 }]),
    at(1),
  ),
  ...inventoryLedgerRules.entriesOf(
    transferOf(main.id, shop.id, "2027-01-12", [{ item_id: item.id, quantity: 4 }]),
    at(2),
  ),
  ...inventoryLedgerRules.entriesOf(
    receiptOf(main.id, "2027-01-15", [{ item_id: item.id, quantity: 10, unit_cost_yen: 130 }]),
    at(3),
  ),
  ...inventoryLedgerRules.entriesOf(
    issueOf(shop.id, "2027-01-20", [{ item_id: item.id, quantity: 5 }]),
    at(4),
  ),
]

test("移動平均法は入庫のたびに単価を改定し、出庫をその時の単価で払い出し、移動を数えない", () => {
  expect(InventoryValuationCalculator.computeMovingAverage(ledger, "2027-01-15")).toEqual({
    method: "moving_average",
    rule_version: "1965-04-01",
    rule_confirmed: false,
    quantity: 20,
    amount_yen: 2300,
    unit_cost: { amount_yen: 2300, quantity: 20 },
  })
  expect(InventoryValuationCalculator.computeMovingAverage(ledger, "2027-01-31")).toMatchObject({
    quantity: 15,
    amount_yen: 1725,
  })
})

test("払い出しの円未満は切り捨て、端数は残る在庫に残し、すべて払い出すと金額は0になる", () => {
  const odd = [
    ...inventoryLedgerRules.entriesOf(
      receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 3, unit_cost_yen: 100 }]),
      at(1),
    ),
    ...inventoryLedgerRules.entriesOf(
      receiptOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 3, unit_cost_yen: 101 }]),
      at(2),
    ),
    ...inventoryLedgerRules.entriesOf(
      issueOf(main.id, "2027-01-12", [{ item_id: item.id, quantity: 1 }]),
      at(3),
    ),
  ]
  expect(InventoryValuationCalculator.computeMovingAverage(odd, "2027-01-12")).toMatchObject({
    quantity: 5,
    amount_yen: 503,
  })
  const all = [
    ...odd,
    ...inventoryLedgerRules.entriesOf(
      issueOf(main.id, "2027-01-13", [{ item_id: item.id, quantity: 5 }]),
      at(4),
    ),
  ]
  expect(InventoryValuationCalculator.computeMovingAverage(all, "2027-01-13")).toMatchObject({
    quantity: 0,
    amount_yen: 0,
    unit_cost: null,
  })
})

test("単価の分からない入庫、在庫の無い時の増やす調整、負の在庫は評価できない", () => {
  const unknown = inventoryLedgerRules.entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 3 }]),
    at(1),
  )
  expect(InventoryValuationCalculator.computeMovingAverage(unknown, "2027-01-10")).toEqual(
    new ConflictError("inventory_valuation_cost_missing"),
  )
  const found = inventoryLedgerRules.entriesOf(
    adjustmentOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 3 }]),
    at(1),
  )
  expect(InventoryValuationCalculator.computeMovingAverage(found, "2027-01-10")).toEqual(
    new ConflictError("inventory_valuation_cost_missing"),
  )
  const negative = inventoryLedgerRules.entriesOf(
    issueOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 1 }]),
    at(1),
  )
  expect(InventoryValuationCalculator.computeMovingAverage(negative, "2027-01-10")).toEqual(
    new ConflictError("inventory_valuation_negative"),
  )
  expect(InventoryValuationCalculator.computeMovingAverage(ledger, "1960-01-01")).toEqual(
    new ConflictError("inventory_valuation_rule_unavailable"),
  )
})

test("総平均法は期首と期中の入庫の金額の合計を総数量で割った単価で期末の在庫を評価する", () => {
  expect(
    InventoryValuationCalculator.computeTotalAverage(ledger, {
      starts_on: "2027-01-11",
      ends_on: "2027-01-31",
      opening_amount_yen: 1000,
    }),
  ).toEqual({
    method: "total_average",
    rule_version: "1965-04-01",
    rule_confirmed: false,
    quantity: 15,
    amount_yen: 1725,
    unit_cost: { amount_yen: 2300, quantity: 20 },
  })
  expect(
    InventoryValuationCalculator.computeTotalAverage(ledger, {
      starts_on: "2027-01-11",
      ends_on: "2027-01-31",
      opening_amount_yen: null,
    }),
  ).toEqual(new ConflictError("inventory_valuation_opening_required"))
  expect(
    InventoryValuationCalculator.computeTotalAverage(ledger, {
      starts_on: "2027-01-01",
      ends_on: "2027-01-31",
      opening_amount_yen: null,
    }),
  ).toMatchObject({ quantity: 15, amount_yen: 1725 })
})
