import { expect, test } from "vitest"
import { readInventoryValuation } from "@open-base/core/commerce/inventory/application/read-inventory-valuation"
import {
  itemOf,
  ledgerOf,
  locationOf,
  receiptOf,
} from "@open-base/core/commerce/inventory/domain/inventory.test-support"

function fake(ledger: ReturnType<typeof ledgerOf>) {
  const disclosed: unknown[] = []
  const context = {
    items: {
      readVersions: async () => ledger.items,
      disclose: async (records: ReadonlyArray<{ id: string; revision: number }>) => {
        disclosed.push(...records)
      },
    },
    entries: { readEntries: async () => ledger.entries },
  }
  return { context, disclosed }
}

test("その日の品目の版が決める方法で評価し、品目の版を監査に残す", async () => {
  const item = itemOf()
  const main = locationOf()
  const receipt = receiptOf(main.id, "2027-01-10", [
    { item_id: item.id, quantity: 4, unit_cost_yen: 250 },
  ])
  const { context, disclosed } = fake(
    ledgerOf({ items: [item], locations: [main], movements: [receipt] }),
  )
  expect(
    await readInventoryValuation(context, {
      item_id: item.id,
      as_of: "2027-01-31",
      period_starts_on: null,
      opening_amount_yen: null,
    }),
  ).toMatchObject({ item_revision: 1, method: "moving_average", quantity: 4, amount_yen: 1000 })
  expect(disclosed).toEqual([{ id: item.id, revision: 1 }])
})

test("方法の無い品目と、期の無い総平均法は評価しない", async () => {
  const unset = itemOf({ valuation_method: null })
  const total = itemOf({ valuation_method: "total_average" })
  const { context, disclosed } = fake(ledgerOf({ items: [unset, total] }))
  const query = { as_of: "2027-01-31", period_starts_on: null, opening_amount_yen: null }
  expect(await readInventoryValuation(context, { ...query, item_id: unset.id })).toBe(
    "inventory_valuation_method_unset",
  )
  expect(await readInventoryValuation(context, { ...query, item_id: total.id })).toBe(
    "inventory_valuation_period_required",
  )
  expect(disclosed).toEqual([])
})
