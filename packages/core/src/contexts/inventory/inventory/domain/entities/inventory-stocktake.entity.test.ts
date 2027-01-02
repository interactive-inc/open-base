import type { InventoryBookValue } from "@open-base/core/inventory/inventory/domain/values/inventory-book.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryStocktakeEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-stocktake.entity"
import {
  bookOf,
  issueOf,
  itemOf,
  locationOf,
  nextId,
  receiptOf,
  stocktakeOf,
} from "@open-base/core/inventory/inventory/test/inventory.test-support"
import { InventoryStocktakeChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-stocktake-change.value"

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

type Fields = ConstructorParameters<typeof InventoryStocktakeChangeValue>[0]

/** 前の版があれば次の版を、無ければ最初の版を足す。 */
function changeStocktake(previous: Fields | null, next: Fields, book: InventoryBookValue) {
  const command = new InventoryStocktakeChangeValue(next)

  return previous
    ? new InventoryStocktakeEntity({
        version: new InventoryStocktakeChangeValue(previous),
        adjustment: null,
      }).change(command, book)
    : InventoryStocktakeEntity.open(command, book)
}

test("数えている途中の版は調整を作らず、確定の版は帳簿の数との差だけを調整にする", () => {
  const { item, other, main, receipt, draft } = counted()
  const ledger = bookOf({ items: [item, other], locations: [main], movements: [receipt] })
  const counting = changeStocktake(null, draft, ledger)
  expect(counting).toBeInstanceOf(InventoryStocktakeEntity)
  if (!(counting instanceof ApplicationError)) {
    expect(counting.adjustment).toBeNull()
  }

  const withDraft = bookOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft],
    movements: [receipt],
  })
  const fixedRevision = fix(draft)
  const fixed = changeStocktake(draft, fixedRevision, withDraft)
  if (fixed instanceof ApplicationError) {
    throw fixed
  }
  expect(fixed.adjustment?.version.movement).toMatchObject({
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
  const balanced = changeStocktake(draft, fix(matching), withDraft)
  if (balanced instanceof ApplicationError) {
    throw balanced
  }
  expect(balanced.adjustment).toBeNull()
})

test("確定の後の訂正は確定の版で、そのときの帳簿の数との差を新しい調整にする", () => {
  const { item, other, main, receipt, draft } = counted()
  const first = fix(draft)
  const firstAdjustment = changeStocktake(
    draft,
    first,
    bookOf({
      items: [item, other],
      locations: [main],
      stocktakes: [draft],
      movements: [receipt],
    }),
  )
  if (firstAdjustment instanceof ApplicationError || !firstAdjustment.adjustment) {
    throw new Error()
  }
  const ledger = bookOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft, first],
    movements: [receipt, firstAdjustment.adjustment.version.movement],
  })
  const correction = {
    ...first,
    expected_revision: 2,
    adjustment_id: nextId(),
    lines: [{ item_id: item.id, counted_quantity: 8, unit: "piece" }],
    reason: "Recount",
  }
  const corrected = changeStocktake(first, correction, ledger)
  if (corrected instanceof ApplicationError) {
    throw corrected
  }
  expect(corrected.adjustment?.version.movement).toMatchObject({
    stocktake: { id: draft.id, revision: 3 },
    lines: [{ item_id: item.id, quantity: 1 }],
  })
  expectFailure(
    changeStocktake(first, { ...correction, status: "counting", adjustment_id: null }, ledger),
    ConflictError,
    "inventory_stocktake_fixed",
  )
  expectFailure(
    changeStocktake(first, { ...correction, adjustment_id: first.adjustment_id }, ledger),
    ConflictError,
    "inventory_stocktake_adjustment_reused",
  )
  expectFailure(
    changeStocktake(first, { ...correction, counted_on: "2027-01-30" }, ledger),
    ConflictError,
    "inventory_stocktake_identity_fixed",
  )
  expectFailure(
    changeStocktake(first, { ...correction, expected_revision: 1 }, ledger),
    ConflictError,
    "inventory_stocktake_revision_conflict",
  )
})

test("同じ置き場と日の二つ目の棚卸、未来の日の確定、後の日に確定した棚卸がある確定を拒む", () => {
  const { item, other, main, receipt, draft } = counted()
  const later = stocktakeOf(main.id, "2027-02-28", [{ item_id: item.id, counted_quantity: 10 }])
  const laterFixed = fix(later)
  const ledger = bookOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft, later, laterFixed],
    movements: [receipt],
  })
  expectFailure(
    changeStocktake(null, stocktakeOf(main.id, "2027-01-31", []), ledger),
    ConflictError,
    "inventory_stocktake_duplicate",
  )
  expectFailure(
    changeStocktake(draft, fix(draft), ledger),
    ConflictError,
    "inventory_stocktake_superseded",
  )
  const future = stocktakeOf(main.id, "2027-04-11", [{ item_id: item.id, counted_quantity: 1 }])
  expectFailure(
    changeStocktake(
      future,
      fix(future),
      bookOf({ items: [item], locations: [main], stocktakes: [future] }),
    ),
    ConflictError,
    "inventory_stocktake_in_future",
  )
})

test("差異の調整が後の日の在庫を負にする確定を拒む", () => {
  const { item, other, main, receipt, draft } = counted()
  const issued = issueOf(main.id, "2027-02-05", [{ item_id: item.id, quantity: 9 }])
  const ledger = bookOf({
    items: [item, other],
    locations: [main],
    stocktakes: [draft],
    movements: [receipt, issued],
  })
  expectFailure(
    changeStocktake(draft, fix(draft), ledger),
    ConflictError,
    "inventory_on_hand_negative",
  )
})

test("数えている途中の版を残さずに、最初の版で確定することはできない", () => {
  const { item, other, main, receipt, draft } = counted()
  const ledger = bookOf({ items: [item, other], locations: [main], movements: [receipt] })
  expectFailure(
    changeStocktake(null, { ...fix(draft), expected_revision: 0 }, ledger),
    ConflictError,
    "inventory_stocktake_first_revision_invalid",
  )
})

test("数えた数が負の帳簿の数より1兆を超えて多い確定を拒み、ちょうど1兆の差は調整にする", () => {
  const item = itemOf({ negative_on_hand: "allow" })
  const main = locationOf()
  const issued = issueOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 500_000_000_000 }])
  const draftOf = (counted_quantity: number) =>
    stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity }])
  const fixed = (draft: Fields) =>
    changeStocktake(
      draft,
      fix(draft),
      bookOf({ items: [item], locations: [main], stocktakes: [draft], movements: [issued] }),
    )
  expectFailure(
    fixed(draftOf(500_000_000_001)),
    ConflictError,
    "inventory_stocktake_difference_out_of_range",
  )
  expect(fixed(draftOf(500_000_000_000))).toMatchObject({
    adjustment: { version: { movement: { lines: [{ quantity: 1_000_000_000_000 }] } } },
  })
})
