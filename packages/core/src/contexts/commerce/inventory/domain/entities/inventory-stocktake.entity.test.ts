import { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import { expect, test } from "vitest"
import { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import {
  issueOf,
  itemOf,
  ledgerOf,
  locationOf,
  nextId,
  receiptOf,
  stocktakeOf,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"

function counted() {
  const item = itemOf()
  const other = itemOf({ name: "Other item" })
  const main = locationOf()
  const receipt = receiptOf(main.id, "2027-01-10", [
    { item_id: item.id, quantity: 10 },
    { item_id: other.id, quantity: 5 },
  ])
  const draft = stocktakeOf(main.id, "2027-01-31", [
    { item_id: item.id, counted_quantity: 7 },
    { item_id: other.id, counted_quantity: 5 },
  ])
  return { item, other, main, receipt, draft }
}

const fix = <T extends ReturnType<typeof stocktakeOf>>(stocktake: T, extra = {}) => ({
  ...stocktake,
  expected_revision: stocktake.expected_revision + 1,
  status: "fixed" as const,
  adjustment_id: nextId(),
  ...extra,
})

test("数えている途中の版は調整を作らず、確定の版は帳簿の数との差だけを調整にする", () => {
  const { item, other, main, receipt, draft } = counted()
  const ledger = ledgerOf({ items: [item, other], locations: [main], movements: [receipt] })
  const counting = InventoryStocktakeEntity.change(null, draft, ledger)
  expect(counting).toBeInstanceOf(InventoryStocktakeEntity)
  if (typeof counting !== "string") expect(counting.adjustment).toBeNull()

  const withDraft = ledgerOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft],
    movements: [receipt],
  })
  const fixedRevision = fix(draft)
  const fixed = InventoryStocktakeEntity.change(draft, fixedRevision, withDraft)
  if (typeof fixed === "string") throw new Error(fixed)
  expect(InventoryMovementRepository.revisionOf(fixed.adjustment!)).toMatchObject({
    id: fixedRevision.adjustment_id,
    kind: "adjustment",
    cause: "count_difference",
    location_id: main.id,
    effective_on: "2027-01-31",
    stocktake: { id: draft.id, revision: 2 },
    lines: [{ item_id: item.id, quantity: -3, unit: "piece" }],
  })

  const matching = {
    ...draft,
    lines: draft.lines.map((line) => ({
      ...line,
      counted_quantity: line.item_id === item.id ? 10 : 5,
    })),
  }
  const balanced = InventoryStocktakeEntity.change(draft, fix(matching), withDraft)
  if (typeof balanced === "string") throw new Error(balanced)
  expect(balanced.adjustment).toBeNull()
})

test("確定の後の訂正は確定の版で、そのときの帳簿の数との差を新しい調整にする", () => {
  const { item, other, main, receipt, draft } = counted()
  const first = fix(draft)
  const firstAdjustment = InventoryStocktakeEntity.change(
    draft,
    first,
    ledgerOf({
      items: [item, other],
      locations: [main],
      stocktakes: [draft],
      movements: [receipt],
    }),
  )
  if (typeof firstAdjustment === "string" || !firstAdjustment.adjustment) throw new Error()
  const ledger = ledgerOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft, first],
    movements: [receipt, InventoryMovementRepository.revisionOf(firstAdjustment.adjustment)],
  })
  const correction = {
    ...first,
    expected_revision: 2,
    adjustment_id: nextId(),
    lines: [{ item_id: item.id, counted_quantity: 8, unit: "piece" }],
    reason: "Recount",
  }
  const corrected = InventoryStocktakeEntity.change(first, correction, ledger)
  if (typeof corrected === "string") throw new Error(corrected)
  expect(InventoryMovementRepository.revisionOf(corrected.adjustment!)).toMatchObject({
    stocktake: { id: draft.id, revision: 3 },
    lines: [{ item_id: item.id, quantity: 1 }],
  })
  expect(
    InventoryStocktakeEntity.change(
      first,
      { ...correction, status: "counting", adjustment_id: null },
      ledger,
    ),
  ).toBe("inventory_stocktake_fixed")
  expect(
    InventoryStocktakeEntity.change(
      first,
      { ...correction, adjustment_id: first.adjustment_id },
      ledger,
    ),
  ).toBe("inventory_stocktake_adjustment_reused")
  expect(
    InventoryStocktakeEntity.change(first, { ...correction, counted_on: "2027-01-30" }, ledger),
  ).toBe("inventory_stocktake_identity_fixed")
  expect(
    InventoryStocktakeEntity.change(first, { ...correction, expected_revision: 1 }, ledger),
  ).toBe("inventory_stocktake_revision_conflict")
})

test("同じ置き場と日の二つ目の棚卸、未来の日の確定、後の日に確定した棚卸がある確定を拒む", () => {
  const { item, other, main, receipt, draft } = counted()
  const later = stocktakeOf(main.id, "2027-02-28", [{ item_id: item.id, counted_quantity: 10 }])
  const laterFixed = fix(later)
  const ledger = ledgerOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft, later, laterFixed],
    movements: [receipt],
  })
  expect(
    InventoryStocktakeEntity.change(null, stocktakeOf(main.id, "2027-01-31", []), ledger),
  ).toBe("inventory_stocktake_duplicate")
  expect(InventoryStocktakeEntity.change(draft, fix(draft), ledger)).toBe(
    "inventory_stocktake_superseded",
  )
  const future = stocktakeOf(main.id, "2027-04-11", [{ item_id: item.id, counted_quantity: 1 }])
  expect(
    InventoryStocktakeEntity.change(
      future,
      fix(future),
      ledgerOf({ items: [item], locations: [main], stocktakes: [future] }),
    ),
  ).toBe("inventory_stocktake_in_future")
})

test("差異の調整が後の日の在庫を負にする確定を拒む", () => {
  const { item, other, main, receipt, draft } = counted()
  const issued = issueOf(main.id, "2027-02-05", [{ item_id: item.id, quantity: 9 }])
  const ledger = ledgerOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft],
    movements: [receipt, issued],
  })
  expect(InventoryStocktakeEntity.change(draft, fix(draft), ledger)).toBe(
    "inventory_on_hand_negative",
  )
})
