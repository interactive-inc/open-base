import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryStocktakeRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-stocktake.repository"
import { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryMovementRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-movement.repository"
import { expect, test } from "vitest"
import { RecordInventoryMovement } from "@open-base/core/inventory/inventory/application/record-inventory-movement"
import { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"
import { InventoryMovementEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-movement.entity"
import {
  issueOf,
  itemOf,
  ledgerOf,
  locationOf,
  receiptOf,
  today,
} from "@open-base/core/inventory/inventory/test/inventory.test-support"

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

/** 入口が読んだ会社の今日と、購買と受注の状態。 */
const facts = { today, isPurchaseReceived: true, receivedItems: [], isOrderConfirmed: true }

function fake(
  ledger: ReturnType<typeof ledgerOf>,
  state: {
    replay?: InventoryMovementEntity
    existing?: InventoryMovementEntity
  } = {},
) {
  const saved: Array<{ movement: InventoryMovementEntity; entryCount: number }> = []
  const reads: InventoryEntryFilter[] = []
  const context = {
    inventoryMovementRepository: repositoryFake(InventoryMovementRepository, {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      save: async (movement: InventoryMovementEntity, _key: string, entryCount: number) => {
        saved.push({ movement, entryCount })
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
      readLedger: async (filter: InventoryEntryFilter) => {
        reads.push(filter)
        return ledger.ledger
      },
    }),
  }
  return { context, saved, reads }
}

test("触れる品目と置き場の組の増減を読み、読んだ数を保存に渡す", async () => {
  const item = itemOf()
  const main = locationOf()
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  const { context, saved, reads } = fake(
    ledgerOf({ items: [item], locations: [main], movements: [receipt] }),
  )
  const issue = issueOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 5 }])
  expect(
    await new RecordInventoryMovement(unitContext, context).execute({
      ...facts,
      ...issue,
      key: "key",
    }),
  ).toEqual({ id: issue.id, revision: 1 })
  expect(reads).toEqual([{ pairs: [{ item_id: item.id, location_id: main.id }] }])
  expect(saved.map((item) => item.entryCount)).toEqual([1])
})

test("同じ冪等キーの再送は記録済みの入出庫を返し、内容が違えば拒否し、同じ識別子は足さない", async () => {
  const item = itemOf()
  const main = locationOf()
  const ledger = ledgerOf({ items: [item], locations: [main] })
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  const recorded = new InventoryMovementEntity({
    version: new InventoryMovementChangeValue(receipt),
  })

  const replayed = fake(ledger, { replay: recorded })
  expect(
    await new RecordInventoryMovement(unitContext, replayed.context).execute({
      ...facts,
      ...receipt,
      key: "key",
    }),
  ).toEqual({
    id: receipt.id,
    revision: 1,
  })
  expectFailure(
    await new RecordInventoryMovement(unitContext, replayed.context).execute({
      ...facts,
      ...receipt,
      reason: "Other",
      key: "key",
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  const existing = fake(ledger, { existing: recorded })
  expectFailure(
    await new RecordInventoryMovement(unitContext, existing.context).execute({
      ...facts,
      ...receipt,
      key: "other",
    }),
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
    await new RecordInventoryMovement(unitContext, context).execute({
      ...facts,
      ...issueOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
      key: "key",
    }),
    ConflictError,
    "inventory_on_hand_negative",
  )
  expect(saved).toEqual([])
})

test("受領の前の購買を指す入庫と、取り消した受注を指す出庫は保存しない", async () => {
  const item = itemOf()
  const main = locationOf()
  const received = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 5 }])
  const { context, saved } = fake(
    ledgerOf({ items: [item], locations: [main], movements: [received] }),
  )
  const receipt = {
    ...receiptOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
    purchase_id: crypto.randomUUID(),
  }
  expectFailure(
    await new RecordInventoryMovement(unitContext, context).execute({
      ...facts,
      ...receipt,
      isPurchaseReceived: false,
      key: "key",
    }),
    ConflictError,
    "inventory_purchase_unavailable",
  )
  const issue = {
    ...issueOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
    order_id: crypto.randomUUID(),
  }
  expectFailure(
    await new RecordInventoryMovement(unitContext, context).execute({
      ...facts,
      ...issue,
      isOrderConfirmed: false,
      key: "key",
    }),
    ConflictError,
    "inventory_order_unavailable",
  )
  expect(saved).toEqual([])
})
