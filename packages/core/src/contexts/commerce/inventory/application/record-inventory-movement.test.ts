import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import type { InventoryMovementCommand } from "@open-base/core/commerce/inventory/domain/values/inventory-movement-change.value"
import { expect, test } from "vitest"
import { RecordInventoryMovement } from "@open-base/core/commerce/inventory/application/record-inventory-movement"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import {
  issueOf,
  itemOf,
  ledgerOf,
  locationOf,
  receiptOf,
  today,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

type InventoryEntryFilter = Readonly<{
  pairs?: ReadonlyArray<
    Readonly<{
      item_id: string
      location_id: string
    }>
  >
  item_id?: string
  location_id?: string
}>

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
const guardOf = (name: string) => fakeWriteEffect({ name })

function fake(
  ledger: ReturnType<typeof ledgerOf>,
  state: {
    replay?: { snapshot: InventoryMovementCommand; revision: number }
    existing?: InventoryMovementCommand
  } = {},
) {
  const saved: Array<{ movement: InventoryMovementEntity; references: readonly unknown[] }> = []
  const reads: InventoryEntryFilter[] = []
  const context = {
    inventoryMovementRepository: repositoryFake(InventoryMovementRepository, {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      save: async (
        movement: InventoryMovementEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ movement, references })
        return { id: movement.id, revision: 1 }
      },
    }),
    inventoryItemRepository: repositoryFake(InventoryItemRepository, {
      readVersions: async () => ledger.items,
    }),
    inventoryLocationRepository: repositoryFake(InventoryLocationRepository, {
      readVersions: async () => ledger.locations,
    }),
    inventoryStocktakeRepository: repositoryFake(InventoryStocktakeRepository, {
      readAtLocations: async () => ledger.stocktakes,
    }),
    inventoryEntryAdapter: repositoryFake(InventoryEntryAdapter, {
      readEntries: async (filter: InventoryEntryFilter) => {
        reads.push(filter)
        return ledger.entries
      },
      requireCount: (_filter: InventoryEntryFilter, count: number) => guardOf(`count:${count}`),
    }),
  }
  return { context, saved, reads }
}

const preparation = { today }

test("触れる品目と置き場の組の増減を読み、読んだ数を保存と同じバッチで確かめる", async () => {
  const item = itemOf()
  const main = locationOf()
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  const { context, saved, reads } = fake(
    ledgerOf({ items: [item], locations: [main], movements: [receipt] }),
  )
  const issue = issueOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 5 }])
  expect(
    await new RecordInventoryMovement(unitContext, {
      ...context,
      ...preparation,
      references: [guardOf("order")],
    }).execute({
      ...issue,
      key: "key",
    }),
  ).toEqual({ id: issue.id, revision: 1 })
  expect(reads).toEqual([{ pairs: [{ item_id: item.id, location_id: main.id }] }])
  expect(saved.map((item) => item.references)).toEqual([[{ name: "order" }, { name: "count:1" }]])
})

test("同じ冪等キーの再送は記録済みの入出庫を返し、内容が違えば拒否し、同じ識別子は足さない", async () => {
  const item = itemOf()
  const main = locationOf()
  const ledger = ledgerOf({ items: [item], locations: [main] })
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  const replayed = fake(ledger, { replay: { snapshot: receipt, revision: 1 } })
  expect(
    await new RecordInventoryMovement(unitContext, { ...replayed.context, ...preparation }).execute(
      {
        ...receipt,
        key: "key",
      },
    ),
  ).toEqual({
    id: receipt.id,
    revision: 1,
  })
  expectFailure(
    await new RecordInventoryMovement(unitContext, { ...replayed.context, ...preparation }).execute(
      {
        ...receipt,
        reason: "Other",
        key: "key",
      },
    ),
    ConflictError,
    "idempotency_key_reused",
  )
  const existing = fake(ledger, { existing: receipt })
  expectFailure(
    await new RecordInventoryMovement(unitContext, { ...existing.context, ...preparation }).execute(
      {
        ...receipt,
        key: "other",
      },
    ),
    ConflictError,
    "inventory_movement_exists",
  )
  expect([...replayed.saved, ...existing.saved]).toEqual([])
})

test("負の在庫になる出庫は保存しない", async () => {
  const item = itemOf()
  const main = locationOf()
  const { context, saved } = fake(ledgerOf({ items: [item], locations: [main] }))
  expectFailure(
    await new RecordInventoryMovement(unitContext, { ...context, ...preparation }).execute({
      ...issueOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
      key: "key",
    }),
    ConflictError,
    "inventory_on_hand_negative",
  )
  expect(saved).toEqual([])
})
