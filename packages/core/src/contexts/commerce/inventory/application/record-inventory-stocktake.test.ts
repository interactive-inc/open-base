import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"
import type { InventoryStocktakeCommand } from "@open-base/core/commerce/inventory/domain/values/inventory-stocktake-change.value"
import { expect, test } from "vitest"
import { RecordInventoryStocktake } from "@open-base/core/commerce/inventory/application/record-inventory-stocktake"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import type { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import {
  itemOf,
  ledgerOf,
  locationOf,
  nextId,
  receiptOf,
  stocktakeOf,
  today,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"

const guardOf = (name: string) => fakeWriteEffect({ name })

function fake(ledger: ReturnType<typeof ledgerOf>, latest: InventoryStocktakeCommand | null) {
  const saved: Array<{ stocktake: InventoryStocktakeEntity; references: readonly unknown[] }> = []
  const context = {
    inventoryStocktakeRepository: repositoryFake(InventoryStocktakeRepository, {
      load: async () => ({ replay: null, latest }),
      readAtLocations: async () => ledger.stocktakes,
      save: async (
        stocktake: InventoryStocktakeEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ stocktake, references })
        return { id: stocktake.id, revision: stocktake.expectedRevision + 1 }
      },
    }),
    inventoryMovementRepository: repositoryFake(InventoryMovementRepository, {
      prepare: (movement: InventoryMovementEntity) => [guardOf(`adjustment:${movement.id}`)],
    }),
    inventoryItemRepository: repositoryFake(InventoryItemRepository, {
      readVersions: async () => ledger.items,
    }),
    inventoryLocationRepository: repositoryFake(InventoryLocationRepository, {
      readVersions: async () => ledger.locations,
    }),
    inventoryEntryAdapter: repositoryFake(InventoryEntryAdapter, {
      readEntries: async () => ledger.entries,
      requireCount: (_filter: unknown, count: number) => guardOf(`count:${count}`),
    }),
  }
  return { context, saved }
}

test("確定の版は差異の調整を棚卸の版より先に同じバッチに並べ、読んだ増減の数を確かめる", async () => {
  const item = itemOf()
  const main = locationOf()
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10 }])
  const draft = stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 9 }])
  const ledger = ledgerOf({
    items: [item],
    locations: [main],
    stocktakes: [draft],
    movements: [receipt],
  })
  const adjustment = nextId()
  const { context, saved } = fake(ledger, draft)
  expect(
    await new RecordInventoryStocktake(unitContext, { ...context, today }).execute({
      ...draft,
      expected_revision: 1,
      status: "fixed",
      adjustment_id: adjustment,
      key: "key",
    }),
  ).toEqual({ id: draft.id, revision: 2 })
  expect(saved.map((item) => item.references)).toEqual([
    [{ name: "count:1" }, { name: `adjustment:${adjustment}` }],
  ])
})

test("数えている途中の版は調整を並べない", async () => {
  const item = itemOf()
  const main = locationOf()
  const ledger = ledgerOf({ items: [item], locations: [main] })
  const { context, saved } = fake(ledger, null)
  const draft = stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 9 }])
  expect(
    await new RecordInventoryStocktake(unitContext, { ...context, today }).execute({
      ...draft,
      key: "key",
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(saved.map((item) => item.references)).toEqual([[{ name: "count:0" }]])
})
