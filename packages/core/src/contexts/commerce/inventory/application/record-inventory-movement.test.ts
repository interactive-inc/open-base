import { expect, test } from "vitest"
import { recordInventoryMovement } from "@open-base/core/commerce/inventory/application/record-inventory-movement"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import type { InventoryMovementCommand } from "@open-base/core/commerce/inventory/domain/inventory-command"
import type { InventoryEntryFilter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import {
  issueOf,
  itemOf,
  ledgerOf,
  locationOf,
  receiptOf,
  today,
} from "@open-base/core/commerce/inventory/domain/inventory.test-support"

/** 保存と同じバッチに並べる文の代わり。中身は見ない。 */
const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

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
    movements: {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      save: async (
        movement: InventoryMovementEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ movement, references })
        return { id: movement.snapshot.id, revision: 1 }
      },
    },
    items: { readVersions: async () => ledger.items },
    locations: { readVersions: async () => ledger.locations },
    stocktakes: { readAtLocations: async () => ledger.stocktakes },
    entries: {
      readEntries: async (filter: InventoryEntryFilter) => {
        reads.push(filter)
        return ledger.entries
      },
      requireCount: (_filter: InventoryEntryFilter, count: number) => guardOf(`count:${count}`),
    },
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
    await recordInventoryMovement(context, issue, "key", preparation, [guardOf("order")]),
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
  expect(await recordInventoryMovement(replayed.context, receipt, "key", preparation)).toEqual({
    id: receipt.id,
    revision: 1,
  })
  expect(
    await recordInventoryMovement(
      replayed.context,
      { ...receipt, reason: "Other" },
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
  const existing = fake(ledger, { existing: receipt })
  expect(await recordInventoryMovement(existing.context, receipt, "other", preparation)).toBe(
    "inventory_movement_exists",
  )
  expect([...replayed.saved, ...existing.saved]).toEqual([])
})

test("負の在庫になる出庫は保存しない", async () => {
  const item = itemOf()
  const main = locationOf()
  const { context, saved } = fake(ledgerOf({ items: [item], locations: [main] }))
  expect(
    await recordInventoryMovement(
      context,
      issueOf(main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
      "key",
      preparation,
    ),
  ).toBe("inventory_on_hand_negative")
  expect(saved).toEqual([])
})
