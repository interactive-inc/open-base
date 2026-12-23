import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import { expect, test } from "vitest"
import { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import {
  adjustmentOf,
  issueOf,
  itemOf,
  ledgerOf,
  locationOf,
  receiptOf,
  stocktakeOf,
  transferOf,
  nextId,
} from "@open-base/core/commerce/inventory/test/inventory.test-support"
import { InventoryMovementChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-movement-change.value"

type MovementSnapshot = ReturnType<typeof InventoryMovementRepository.revisionOf>

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

function stocked() {
  const item = itemOf()
  const main = locationOf()
  const shop = locationOf({ name: "Shop shelf" })
  const receipt = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 10 }])
  return { item, main, shop, receipt }
}

test("在庫を超える出庫と、過去の日付で後の日の在庫を負にする出庫を拒む", () => {
  const { item, main, shop, receipt } = stocked()
  const later = issueOf(main.id, "2027-01-20", [{ item_id: item.id, quantity: 8 }])
  const ledger = ledgerOf({ items: [item], locations: [main, shop], movements: [receipt, later] })
  const record = (movement: MovementSnapshot) =>
    InventoryMovementEntity.record(new InventoryMovementChangeValue(movement), ledger)
  expectFailure(
    record(issueOf(main.id, "2027-01-21", [{ item_id: item.id, quantity: 3 }])),
    ConflictError,
    "inventory_on_hand_negative",
  )
  expectFailure(
    record(issueOf(main.id, "2027-01-05", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_on_hand_negative",
  )
  expectFailure(
    record(issueOf(main.id, "2027-01-15", [{ item_id: item.id, quantity: 3 }])),
    ConflictError,
    "inventory_on_hand_negative",
  )
  const accepted = record(issueOf(main.id, "2027-01-15", [{ item_id: item.id, quantity: 2 }]))
  expect(accepted).toBeInstanceOf(InventoryMovementEntity)
})

test("負の在庫を許す品目は、在庫を超える出庫を受け付ける", () => {
  const item = itemOf({ negative_on_hand: "allow" })
  const main = locationOf()
  const ledger = ledgerOf({ items: [item], locations: [main] })
  expect(
    InventoryMovementEntity.record(
      new InventoryMovementChangeValue(
        issueOf(main.id, "2027-01-05", [{ item_id: item.id, quantity: 1 }]),
      ),
      ledger,
    ),
  ).toBeInstanceOf(InventoryMovementEntity)
})

test("移動は出す置き場の減と入れる置き場の増に分け、出す置き場の在庫を超えない", () => {
  const { item, main, shop, receipt } = stocked()
  const ledger = ledgerOf({ items: [item], locations: [main, shop], movements: [receipt] })
  const moved = InventoryMovementEntity.record(
    new InventoryMovementChangeValue(
      transferOf(main.id, shop.id, "2027-01-11", [{ item_id: item.id, quantity: 4 }]),
    ),
    ledger,
  )
  expect(moved).toBeInstanceOf(InventoryMovementEntity)
  if (moved instanceof ApplicationError) {
    return
  }
  expect(moved.entries.map((entry) => [entry.location_id, entry.quantity])).toEqual([
    [main.id, -4],
    [shop.id, 4],
  ])
  expectFailure(
    InventoryMovementEntity.record(
      new InventoryMovementChangeValue(
        transferOf(shop.id, main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
      ),
      ledger,
    ),
    ConflictError,
    "inventory_on_hand_negative",
  )
  expect(() =>
    InventoryMovementEntity.record(
      new InventoryMovementChangeValue(
        transferOf(main.id, main.id, "2027-01-11", [{ item_id: item.id, quantity: 1 }]),
      ),
      ledger,
    ),
  ).toThrow()
})

test("未来の日付、知らない品目、単位の違い、閉鎖した置き場、取扱終了の品目への入庫を拒む", () => {
  const { item, main, shop } = stocked()
  const closed = {
    ...shop,
    expected_revision: 1,
    status: "closed" as const,
    effective_on: "2027-02-01",
  }
  const ended = {
    ...item,
    expected_revision: 1,
    status: "discontinued" as const,
    effective_on: "2027-03-01",
  }
  const ledger = ledgerOf({ items: [item, ended], locations: [main, shop, closed] })
  const record = (movement: MovementSnapshot) =>
    InventoryMovementEntity.record(new InventoryMovementChangeValue(movement), ledger)
  expectFailure(
    record(receiptOf(main.id, "2027-04-11", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_movement_in_future",
  )
  expectFailure(
    record(receiptOf(main.id, "2027-01-10", [{ item_id: nextId(), quantity: 1 }])),
    ConflictError,
    "inventory_item_unavailable",
  )
  expectFailure(
    record(receiptOf(main.id, "2026-12-31", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_item_not_effective",
  )
  const grams = receiptOf(main.id, "2027-01-10", [{ item_id: item.id, quantity: 1 }])
  grams.lines[0] = { ...grams.lines[0]!, unit: "gram" }
  expectFailure(record(grams), ConflictError, "inventory_unit_mismatch")
  expectFailure(
    record(receiptOf(shop.id, "2027-02-01", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_location_not_active",
  )
  expectFailure(
    record(receiptOf(nextId(), "2027-02-01", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_location_unavailable",
  )
  expectFailure(
    record(receiptOf(main.id, "2027-03-01", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_item_discontinued",
  )
  expect(
    record(receiptOf(main.id, "2027-02-28", [{ item_id: item.id, quantity: 1 }])),
  ).toBeInstanceOf(InventoryMovementEntity)
})

test("確定した棚卸が数えた日までの増減は締め、後の日と別の置き場は受け付ける", () => {
  const { item, main, shop, receipt } = stocked()
  const counted = stocktakeOf(main.id, "2027-01-31", [{ item_id: item.id, counted_quantity: 10 }])
  const fixed = {
    ...counted,
    expected_revision: 1,
    status: "fixed" as const,
    adjustment_id: nextId(),
  }
  const ledger = ledgerOf({
    items: [item],
    locations: [main, shop],
    stocktakes: [counted, fixed],
    movements: [receipt],
  })
  const record = (movement: MovementSnapshot) =>
    InventoryMovementEntity.record(new InventoryMovementChangeValue(movement), ledger)
  expectFailure(
    record(receiptOf(main.id, "2027-01-31", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_period_counted",
  )
  expectFailure(
    record(transferOf(shop.id, main.id, "2027-01-20", [{ item_id: item.id, quantity: 1 }])),
    ConflictError,
    "inventory_period_counted",
  )
  expect(
    record(receiptOf(main.id, "2027-02-01", [{ item_id: item.id, quantity: 1 }])),
  ).toBeInstanceOf(InventoryMovementEntity)
  expect(
    record(receiptOf(shop.id, "2027-01-20", [{ item_id: item.id, quantity: 1 }])),
  ).toBeInstanceOf(InventoryMovementEntity)
})

test("棚卸の差異の調整は人やAIが直接記録できない", () => {
  const { item, main, receipt } = stocked()
  const ledger = ledgerOf({ items: [item], locations: [main], movements: [receipt] })
  const damage = adjustmentOf(main.id, "2027-01-12", [{ item_id: item.id, quantity: -2 }])
  expect(
    InventoryMovementEntity.record(new InventoryMovementChangeValue(damage), ledger),
  ).toBeInstanceOf(InventoryMovementEntity)
  expectFailure(
    InventoryMovementEntity.record(
      new InventoryMovementChangeValue({
        ...damage,
        cause: "count_difference",
        stocktake: { id: nextId(), revision: 2 },
      }),
      ledger,
    ),
    ConflictError,
    "inventory_stocktake_adjustment_reserved",
  )
})
