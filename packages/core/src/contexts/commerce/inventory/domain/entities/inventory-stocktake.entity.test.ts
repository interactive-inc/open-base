import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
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
import { InventoryStocktakeChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-stocktake-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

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
  const counting = InventoryStocktakeEntity.change(
    null,
    new InventoryStocktakeChangeValue(draft),
    ledger,
  )
  expect(counting).toBeInstanceOf(InventoryStocktakeEntity)
  if (!(counting instanceof ApplicationError)) {
    expect(counting.adjustment).toBeNull()
  }

  const withDraft = ledgerOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft],
    movements: [receipt],
  })
  const fixedRevision = fix(draft)
  const fixed = InventoryStocktakeEntity.change(
    draft,
    new InventoryStocktakeChangeValue(fixedRevision),
    withDraft,
  )
  if (fixed instanceof ApplicationError) {
    throw fixed
  }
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
  const balanced = InventoryStocktakeEntity.change(
    draft,
    new InventoryStocktakeChangeValue(fix(matching)),
    withDraft,
  )
  if (balanced instanceof ApplicationError) {
    throw balanced
  }
  expect(balanced.adjustment).toBeNull()
})

test("確定の後の訂正は確定の版で、そのときの帳簿の数との差を新しい調整にする", () => {
  const { item, other, main, receipt, draft } = counted()
  const first = fix(draft)
  const firstAdjustment = InventoryStocktakeEntity.change(
    draft,
    new InventoryStocktakeChangeValue(first),
    ledgerOf({
      items: [item, other],
      locations: [main],
      stocktakes: [draft],
      movements: [receipt],
    }),
  )
  if (firstAdjustment instanceof ApplicationError || !firstAdjustment.adjustment) {
    throw new Error()
  }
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
  const corrected = InventoryStocktakeEntity.change(
    first,
    new InventoryStocktakeChangeValue(correction),
    ledger,
  )
  if (corrected instanceof ApplicationError) {
    throw corrected
  }
  expect(InventoryMovementRepository.revisionOf(corrected.adjustment!)).toMatchObject({
    stocktake: { id: draft.id, revision: 3 },
    lines: [{ item_id: item.id, quantity: 1 }],
  })
  expectFailure(
    InventoryStocktakeEntity.change(
      first,
      new InventoryStocktakeChangeValue({ ...correction, status: "counting", adjustment_id: null }),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_fixed",
  )
  expectFailure(
    InventoryStocktakeEntity.change(
      first,
      new InventoryStocktakeChangeValue({ ...correction, adjustment_id: first.adjustment_id }),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_adjustment_reused",
  )
  expectFailure(
    InventoryStocktakeEntity.change(
      first,
      new InventoryStocktakeChangeValue({ ...correction, counted_on: "2027-01-30" }),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_identity_fixed",
  )
  expectFailure(
    InventoryStocktakeEntity.change(
      first,
      new InventoryStocktakeChangeValue({ ...correction, expected_revision: 1 }),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_revision_conflict",
  )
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
  expectFailure(
    InventoryStocktakeEntity.change(
      null,
      new InventoryStocktakeChangeValue(stocktakeOf(main.id, "2027-01-31", [])),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_duplicate",
  )
  expectFailure(
    InventoryStocktakeEntity.change(draft, new InventoryStocktakeChangeValue(fix(draft)), ledger),
    ConflictError,
    "inventory_stocktake_superseded",
  )
  const future = stocktakeOf(main.id, "2027-04-11", [{ item_id: item.id, counted_quantity: 1 }])
  expectFailure(
    InventoryStocktakeEntity.change(
      future,
      new InventoryStocktakeChangeValue(fix(future)),
      ledgerOf({ items: [item], locations: [main], stocktakes: [future] }),
    ),
    ConflictError,
    "inventory_stocktake_in_future",
  )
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
  expectFailure(
    InventoryStocktakeEntity.change(draft, new InventoryStocktakeChangeValue(fix(draft)), ledger),
    ConflictError,
    "inventory_on_hand_negative",
  )
})

test("数えている途中の版を残さずに、最初の版で確定することはできない", () => {
  const { item, other, main, receipt, draft } = counted()
  const ledger = ledgerOf({ items: [item, other], locations: [main], movements: [receipt] })
  expectFailure(
    InventoryStocktakeEntity.change(
      null,
      new InventoryStocktakeChangeValue({ ...fix(draft), expected_revision: 0 }),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_first_revision_invalid",
  )
})
