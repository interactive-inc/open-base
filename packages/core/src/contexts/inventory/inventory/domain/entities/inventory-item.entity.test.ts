import type { InventoryEntryValue } from "@open-base/core/inventory/inventory/domain/values/inventory-entry.value"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryItemEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-item.entity"
import {
  entriesOf,
  issueOf,
  itemOf,
  locationOf,
  nextId,
  receiptOf,
} from "@open-base/core/inventory/inventory/test/inventory.test-support"
import { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

type Fields = ConstructorParameters<typeof InventoryItemChangeValue>[0]

/** 前の版があれば次の版を、無ければ最初の版を足す。 */
function changeItem(previous: Fields | null, next: Fields, entries: InventoryEntryValue[]) {
  const command = new InventoryItemChangeValue(next)
  const ledger = new InventoryLedgerValue({ entries })

  return previous
    ? new InventoryItemEntity({ version: new InventoryItemChangeValue(previous) }).change(
        command,
        ledger,
      )
    : InventoryItemEntity.open(command)
}

test("負の在庫の扱いは既定で拒み、商品の識別子と単位は最初の版から変えない", () => {
  const item = itemOf()
  const { negative_on_hand: _, ...input } = item
  const created = changeItem(null, input, [])
  if (created instanceof ApplicationError) {
    throw created
  }
  expect(created.version.negative_on_hand).toBe("reject")
  const next = { ...item, expected_revision: 1, effective_on: "2027-02-01" }
  expectFailure(
    changeItem(item, { ...next, unit: "gram" }, []),
    ConflictError,
    "inventory_item_identity_fixed",
  )
  expectFailure(
    changeItem(item, { ...next, offering: { id: nextId(), revision: 1 } }, []),
    ConflictError,
    "inventory_item_identity_fixed",
  )
  expect(
    changeItem(item, { ...next, offering: { ...item.offering, revision: 2 } }, []),
  ).toBeInstanceOf(InventoryItemEntity)
  expectFailure(
    changeItem(item, { ...next, effective_on: "2026-12-01" }, []),
    ConflictError,
    "inventory_item_effective_backward",
  )
})

test("負の在庫が記録されている品目は拒む扱いに戻せず、入庫のある日から後は取扱終了にできない", () => {
  const main = locationOf()
  const item = itemOf({ negative_on_hand: "allow" })
  const negative = entriesOf(
    issueOf(main.id, "2027-01-05", [{ item_id: item.id, quantity: 2 }]),
    "a",
  )
  const refill = entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 2 }]),
    "b",
  )
  const next = {
    ...item,
    expected_revision: 1,
    negative_on_hand: "reject" as const,
    effective_on: "2027-02-01",
  }
  expectFailure(changeItem(item, next, negative), ConflictError, "inventory_on_hand_negative")
  expectFailure(
    changeItem(item, next, [...negative, ...refill]),
    ConflictError,
    "inventory_on_hand_negative",
  )
  const received = entriesOf(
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
    changeItem(item, ended, received),
    ConflictError,
    "inventory_item_received_after_discontinued",
  )
  expect(changeItem(item, { ...ended, effective_on: "2027-01-11" }, received)).toBeInstanceOf(
    InventoryItemEntity,
  )
})
