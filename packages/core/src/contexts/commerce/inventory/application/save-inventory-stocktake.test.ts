import { expect, test } from "vitest"
import { saveInventoryStocktake } from "@open-base/core/commerce/inventory/application/save-inventory-stocktake"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import type { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import type { InventoryStocktakeCommand } from "@open-base/core/commerce/inventory/domain/inventory-command"
import {
  itemOf,
  ledgerOf,
  locationOf,
  nextId,
  receiptOf,
  stocktakeOf,
  today,
} from "@open-base/core/commerce/inventory/domain/inventory.test-support"

const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

function fake(ledger: ReturnType<typeof ledgerOf>, latest: InventoryStocktakeCommand | null) {
  const saved: Array<{ stocktake: InventoryStocktakeEntity; references: readonly unknown[] }> = []
  const context = {
    stocktakes: {
      load: async () => ({ replay: null, latest }),
      readAtLocations: async () => ledger.stocktakes,
      save: async (
        stocktake: InventoryStocktakeEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ stocktake, references })
        return { id: stocktake.snapshot.id, revision: stocktake.snapshot.expected_revision + 1 }
      },
    },
    movements: {
      prepare: (movement: InventoryMovementEntity) => [
        guardOf(`adjustment:${movement.snapshot.id}`),
      ],
    },
    items: { readVersions: async () => ledger.items },
    locations: { readVersions: async () => ledger.locations },
    entries: {
      readEntries: async () => ledger.entries,
      requireCount: (_filter: unknown, count: number) => guardOf(`count:${count}`),
    },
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
    await saveInventoryStocktake(
      context,
      { ...draft, expected_revision: 1, status: "fixed", adjustment_id: adjustment },
      "key",
      { today },
    ),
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
  expect(await saveInventoryStocktake(context, draft, "key", { today })).toEqual({
    id: draft.id,
    revision: 1,
  })
  expect(saved.map((item) => item.references)).toEqual([[{ name: "count:0" }]])
})
