import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryLocationEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-location.entity"
import {
  issueOf,
  itemOf,
  locationOf,
  receiptOf,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"
import { inventoryLedgerRules } from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"
import { InventoryLocationChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-location-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

test("在庫が残る置き場と、閉鎖する日から後に増減のある置き場は閉鎖できない", () => {
  const item = itemOf()
  const main = locationOf()
  const receipt = inventoryLedgerRules.entriesOf(
    receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 3 }]),
    "a",
  )
  const issue = inventoryLedgerRules.entriesOf(
    issueOf(main.id, "2027-01-20", [{ item_id: item.id, quantity: 3 }]),
    "b",
  )
  const close = (effectiveOn: string) => ({
    ...main,
    expected_revision: 1,
    status: "closed" as const,
    effective_on: effectiveOn,
  })
  expectFailure(
    InventoryLocationEntity.change(main, new InventoryLocationChangeValue(close("2027-01-15")), {
      entries: receipt,
    }),
    ConflictError,
    "inventory_location_not_empty",
  )
  expectFailure(
    InventoryLocationEntity.change(main, new InventoryLocationChangeValue(close("2027-01-15")), {
      entries: [...receipt, ...issue],
    }),
    ConflictError,
    "inventory_location_not_empty",
  )
  expect(
    InventoryLocationEntity.change(main, new InventoryLocationChangeValue(close("2027-01-21")), {
      entries: [...receipt, ...issue],
    }),
  ).toBeInstanceOf(InventoryLocationEntity)
  expectFailure(
    InventoryLocationEntity.change(main, new InventoryLocationChangeValue(close("2026-12-31")), {
      entries: [],
    }),
    ConflictError,
    "inventory_location_effective_backward",
  )
  expectFailure(
    InventoryLocationEntity.change(null, new InventoryLocationChangeValue(close("2027-01-21")), {
      entries: [],
    }),
    ConflictError,
    "inventory_location_revision_conflict",
  )
})
