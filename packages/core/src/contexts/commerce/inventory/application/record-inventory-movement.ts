import {
  inventoryMovementCommandSchema,
  type InventoryMovementCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import { entriesOf } from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import type { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"

type Context = Readonly<{
  movements: Pick<InventoryMovementRepository, "load" | "save">
  items: Pick<InventoryItemRepository, "readVersions">
  locations: Pick<InventoryLocationRepository, "readVersions">
  stocktakes: Pick<InventoryStocktakeRepository, "readAtLocations">
  entries: Pick<InventoryEntryAdapter, "readEntries" | "requireCount">
}>

/** 合成側が用意する、会社の今日。 */
export type InventoryMovementPreparation = Readonly<{ today: string }>

/**
 * 入出庫を一件記録する。同じ冪等キーの再送は記録済みの入出庫を返し、内容が違えば拒否する。同じ識別子の入出庫は足さない。
 * 行の品目、置き場、置き場の棚卸、触れる品目と置き場の組の増減を読んで確かめ、読んだ増減の数が保存の時にも変わって
 * いないことを同じバッチで確かめる。入庫が指す購買、出庫が指す受注は、合成側が各所有者の公開操作で確かめ、その文を
 * `references` に渡す。負の在庫と締めた期間への記録はtriggerも拒む。
 */
export async function recordInventoryMovement(
  c: Context,
  input: InventoryMovementCommand,
  key: string,
  preparation: InventoryMovementPreparation,
  references: readonly D1PreparedStatement[] = [],
) {
  const command = inventoryMovementCommandSchema.parse(input)
  const { replay, existing } = await c.movements.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if (existing) return "inventory_movement_exists"
  const projected = entriesOf(command, "")
  const pairs = [
    ...new Map(
      projected.map((entry) => [
        `${entry.item_id}:${entry.location_id}`,
        { item_id: entry.item_id, location_id: entry.location_id },
      ]),
    ).values(),
  ]
  const locationIds = [...new Set(projected.map((entry) => entry.location_id))]
  const [items, locations, stocktakes, entries] = await Promise.all([
    c.items.readVersions(projected.map((entry) => entry.item_id)),
    c.locations.readVersions(locationIds),
    c.stocktakes.readAtLocations(locationIds),
    c.entries.readEntries({ pairs }),
  ])
  const movement = InventoryMovementEntity.record(command, {
    ...preparation,
    items,
    locations,
    stocktakes,
    entries,
  })
  if (typeof movement === "string") return movement
  return c.movements.save(movement, key, [
    ...references,
    c.entries.requireCount({ pairs }, entries.length),
  ])
}
