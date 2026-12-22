import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"
import type { InventoryStocktakeCommand } from "@open-base/core/commerce/inventory/domain/values/inventory-stocktake-change.value"
import { expect, test } from "vitest"
import { RecordInventoryStocktake } from "@open-base/core/commerce/inventory/application/record-inventory-stocktake"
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

function fake(ledger: ReturnType<typeof ledgerOf>, latest: InventoryStocktakeCommand | null) {
  const saved: Array<{ stocktake: InventoryStocktakeEntity; entryCount: number }> = []
  const context = {
    inventoryStocktakeRepository: repositoryFake(InventoryStocktakeRepository, {
      load: async () => ({ replay: null, latest }),
      readAtLocations: async () => ledger.stocktakes,
      save: async (stocktake: InventoryStocktakeEntity, _key: string, entryCount: number) => {
        saved.push({ stocktake, entryCount })
        return { id: stocktake.id, revision: stocktake.expectedRevision + 1 }
      },
    }),
    inventoryItemRepository: repositoryFake(InventoryItemRepository, {
      readVersions: async () => ledger.items,
    }),
    inventoryLocationRepository: repositoryFake(InventoryLocationRepository, {
      readVersions: async () => ledger.locations,
    }),
    inventoryEntryAdapter: repositoryFake(InventoryEntryAdapter, {
      readEntries: async () => ledger.entries,
    }),
  }
  return { context, saved }
}

test("確定の版は差異の調整を作り、読んだ増減の数と一緒に保存に渡す", async () => {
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
    await new RecordInventoryStocktake(unitContext, context).execute({
      today,
      ...draft,
      expected_revision: 1,
      status: "fixed",
      adjustment_id: adjustment,
      key: "key",
    }),
  ).toEqual({ id: draft.id, revision: 2 })
  expect(saved.map((item) => [item.stocktake.adjustment?.id, item.entryCount])).toEqual([
    [adjustment, 1],
  ])
})

test("数えている途中の版は調整を作らない", async () => {
  const item = itemOf()
  const main = locationOf()
  const ledger = ledgerOf({ items: [item], locations: [main] })
  const { context, saved } = fake(ledger, null)
  const draft = stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 9 }])
  expect(
    await new RecordInventoryStocktake(unitContext, context).execute({
      today,
      ...draft,
      key: "key",
    }),
  ).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(saved.map((item) => [item.stocktake.adjustment, item.entryCount])).toEqual([[null, 0]])
})
