import type { InventoryEntryValue } from "@open-base/core/inventory/inventory/domain/values/inventory-entry.value"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryLocationEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-location.entity"
import {
  entriesOf,
  issueOf,
  itemOf,
  locationOf,
  receiptOf,
} from "@open-base/core/inventory/inventory/test/inventory.test-support"
import { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

type Fields = ConstructorParameters<typeof InventoryLocationChangeValue>[0]

/** 前の版があれば次の版を、無ければ最初の版を足す。 */
function changeLocation(previous: Fields | null, next: Fields, entries: InventoryEntryValue[]) {
  const command = new InventoryLocationChangeValue(next)
  const ledger = new InventoryLedgerValue({ entries })

  return previous
    ? new InventoryLocationEntity({ version: new InventoryLocationChangeValue(previous) }).change(
        command,
        ledger,
      )
    : InventoryLocationEntity.open(command, ledger)
}

test("在庫が残る置き場と、閉鎖する日から後に増減のある置き場は閉鎖できない", () => {
  const item = itemOf()
  const main = locationOf()
  const receipt = entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 3 }]),
    "a",
  )
  const issue = entriesOf(issueOf(main.id, "2027-01-20", [{ item_id: item.id, quantity: 3 }]), "b")
  const close = (effectiveOn: string) => ({
    ...main,
    expected_revision: 1,
    status: "closed" as const,
    effective_on: effectiveOn,
  })
  expectFailure(
    changeLocation(main, close("2027-01-15"), receipt),
    ConflictError,
    "inventory_location_not_empty",
  )
  expectFailure(
    changeLocation(main, close("2027-01-15"), [...receipt, ...issue]),
    ConflictError,
    "inventory_location_not_empty",
  )
  expect(changeLocation(main, close("2027-01-21"), [...receipt, ...issue])).toBeInstanceOf(
    InventoryLocationEntity,
  )
  expectFailure(
    changeLocation(main, close("2026-12-31"), []),
    ConflictError,
    "inventory_location_effective_backward",
  )
  expectFailure(
    changeLocation(null, close("2027-01-21"), []),
    ConflictError,
    "inventory_location_revision_conflict",
  )
})
