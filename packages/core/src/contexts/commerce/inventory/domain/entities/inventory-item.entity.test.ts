import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryItemEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-item.entity"
import {
  issueOf,
  itemOf,
  locationOf,
  nextId,
  receiptOf,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"
import { inventoryLedgerRules } from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"
import { InventoryItemChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-item-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

test("負の在庫の扱いは既定で拒み、商品の識別子と単位は最初の版から変えない", () => {
  const item = itemOf()
  const { negative_on_hand: _, ...input } = item
  const created = InventoryItemEntity.change(null, new InventoryItemChangeValue(input), {
    entries: [],
  })
  if (created instanceof ApplicationError) {
    throw created
  }
  expect(created.negativeOnHand).toBe("reject")
  const next = { ...item, expected_revision: 1, effective_on: "2027-02-01" }
  expectFailure(
    InventoryItemEntity.change(item, new InventoryItemChangeValue({ ...next, unit: "gram" }), {
      entries: [],
    }),
    ConflictError,
    "inventory_item_identity_fixed",
  )
  expectFailure(
    InventoryItemEntity.change(
      item,
      new InventoryItemChangeValue({ ...next, offering: { id: nextId(), revision: 1 } }),
      { entries: [] },
    ),
    ConflictError,
    "inventory_item_identity_fixed",
  )
  expect(
    InventoryItemEntity.change(
      item,
      new InventoryItemChangeValue({ ...next, offering: { ...item.offering, revision: 2 } }),
      { entries: [] },
    ),
  ).toBeInstanceOf(InventoryItemEntity)
  expectFailure(
    InventoryItemEntity.change(
      item,
      new InventoryItemChangeValue({ ...next, effective_on: "2026-12-01" }),
      { entries: [] },
    ),
    ConflictError,
    "inventory_item_effective_backward",
  )
})

test("負の在庫が記録されている品目は拒む扱いに戻せず、入庫のある日から後は取扱終了にできない", () => {
  const main = locationOf()
  const item = itemOf({ negative_on_hand: "allow" })
  const negative = inventoryLedgerRules.entriesOf(
    issueOf(main.id, "2027-01-05", [{ item_id: item.id, quantity: 2 }]),
    "a",
  )
  const refill = inventoryLedgerRules.entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 2 }]),
    "b",
  )
  const next = {
    ...item,
    expected_revision: 1,
    negative_on_hand: "reject" as const,
    effective_on: "2027-02-01",
  }
  expectFailure(
    InventoryItemEntity.change(item, new InventoryItemChangeValue(next), { entries: negative }),
    ConflictError,
    "inventory_on_hand_negative",
  )
  expectFailure(
    InventoryItemEntity.change(item, new InventoryItemChangeValue(next), {
      entries: [...negative, ...refill],
    }),
    ConflictError,
    "inventory_on_hand_negative",
  )
  const received = inventoryLedgerRules.entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 2 }]),
    "c",
  )
  const ended = {
    ...item,
    expected_revision: 1,
    status: "discontinued" as const,
    effective_on: "2027-01-10",
  }
  expectFailure(
    InventoryItemEntity.change(item, new InventoryItemChangeValue(ended), { entries: received }),
    ConflictError,
    "inventory_item_received_after_discontinued",
  )
  expect(
    InventoryItemEntity.change(
      item,
      new InventoryItemChangeValue({ ...ended, effective_on: "2027-01-11" }),
      { entries: received },
    ),
  ).toBeInstanceOf(InventoryItemEntity)
})
