import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InventoryItemEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-item.entity"
import { InventoryLocationEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-location.entity"
import { InventoryMovementEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-movement.entity"
import {
  bookOf,
  issueOf,
  itemOf,
  locationOf,
  receiptOf,
  transferOf,
} from "@open-base/core/inventory/inventory/test/inventory.test-support"
import { setupInventory } from "@open-base/core/inventory/inventory/test/inventory-d1.test-support"
import { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"
import { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"
import { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"

const key = () => crypto.randomUUID()

/** 検査を通した入出庫をRepositoryで保存する。 */
function saver(c: Awaited<ReturnType<typeof setupInventory>>, book: ReturnType<typeof bookOf>) {
  return async (movement: ConstructorParameters<typeof InventoryMovementChangeValue>[0]) => {
    const entity = InventoryMovementEntity.record(new InventoryMovementChangeValue(movement), book)
    if (entity instanceof ApplicationError) {
      throw entity
    }
    const recorded = await c.inventoryEntryAdapter.readLedger({ pairs: entity.pairs })
    // 確かめた後に増減が足されていれば、保存しない。
    expect(
      await c.inventoryMovementRepository.save(entity, key(), recorded.entries.length + 1),
    ).toBeInstanceOf(ConflictError)
    expect(
      await c.inventoryMovementRepository.save(entity, key(), recorded.entries.length),
    ).toEqual({
      id: movement.id,
      revision: 1,
    })
  }
}

test("増減を範囲で読み、ある日の在庫を返す", async () => {
  const c = await setupInventory()
  const item = itemOf({ negative_on_hand: "allow" })
  const other = itemOf({ negative_on_hand: "allow" })
  const main = locationOf()
  const shop = locationOf()
  for (const value of [item, other]) {
    const entity = InventoryItemEntity.open(new InventoryItemChangeValue(value))
    if (entity instanceof ApplicationError) {
      throw entity
    }
    await c.inventoryItemRepository.save(entity, key(), 0)
  }
  for (const value of [main, shop]) {
    const entity = InventoryLocationEntity.open(
      new InventoryLocationChangeValue(value),
      new InventoryLedgerValue({ entries: [] }),
    )
    if (entity instanceof ApplicationError) {
      throw entity
    }
    await c.inventoryLocationRepository.save(entity, key(), 0)
  }
  const save = saver(c, bookOf({ items: [item, other], locations: [main, shop] }))
  await save(
    receiptOf(main.id, "2027-01-10", [
      { item_id: item.id, quantity: 6 },
      { item_id: other.id, quantity: 2 },
    ]),
  )
  await save(transferOf(main.id, shop.id, "2027-01-11", [{ item_id: item.id, quantity: 2 }]))
  await save(issueOf(shop.id, "2027-01-12", [{ item_id: other.id, quantity: 1 }]))

  const pair = await c.inventoryEntryAdapter.readLedger({
    pairs: [{ item_id: item.id, location_id: main.id }],
  })
  expect(pair.entries.map((entry) => [entry.kind, entry.quantity])).toEqual([
    ["receipt", 6],
    ["transfer", -2],
  ])
  expect(await c.inventoryEntryAdapter.readLedger({ pairs: [] })).toEqual(
    new InventoryLedgerValue({ entries: [] }),
  )
  expect(await c.inventoryEntryAdapter.readLedger({})).toEqual(
    new InventoryLedgerValue({ entries: [] }),
  )
  expect(
    (await c.inventoryEntryAdapter.readLedger({ location_id: shop.id })).entries.map(
      (entry) => entry.quantity,
    ),
  ).toEqual([2, -1])

  expect(await c.inventoryEntryAdapter.readOnHand({ as_of: "2027-01-12" })).toEqual(
    [
      { item_id: item.id, location_id: main.id, quantity: 4 },
      { item_id: item.id, location_id: shop.id, quantity: 2 },
      { item_id: other.id, location_id: main.id, quantity: 2 },
      { item_id: other.id, location_id: shop.id, quantity: -1 },
    ].toSorted((left, right) =>
      `${left.item_id}${left.location_id}`.localeCompare(`${right.item_id}${right.location_id}`),
    ),
  )
  expect(
    await c.inventoryEntryAdapter.readOnHand({ as_of: "2027-01-10", item_id: item.id }),
  ).toEqual([{ item_id: item.id, location_id: main.id, quantity: 6 }])
})
