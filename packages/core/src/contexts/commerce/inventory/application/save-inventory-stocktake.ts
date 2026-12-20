import {
  inventoryStocktakeCommandSchema,
  type InventoryStocktakeCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import type { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"

type Context = Readonly<{
  stocktakes: Pick<InventoryStocktakeRepository, "load" | "save" | "readAtLocations">
  movements: Pick<InventoryMovementRepository, "prepare">
  items: Pick<InventoryItemRepository, "readVersions">
  locations: Pick<InventoryLocationRepository, "readVersions">
  entries: Pick<InventoryEntryAdapter, "readEntries" | "requireCount">
}>

/** 合成側が用意する、会社の今日。 */
export type InventoryStocktakePreparation = Readonly<{ today: string }>

/**
 * 棚卸の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。置き場の版、棚卸、増減と、行の品目を
 * 読んで確かめる。確定の版では、数えた日の終わりの帳簿の数との差を棚卸の差異の調整として、棚卸の版より先に同じバッチに
 * 並べる。読んだ置き場の増減の数が保存の時にも変わっていないことも同じバッチで確かめる。
 */
export async function saveInventoryStocktake(
  c: Context,
  input: InventoryStocktakeCommand,
  key: string,
  preparation: InventoryStocktakePreparation,
) {
  const command = inventoryStocktakeCommandSchema.parse(input)
  const { replay, latest } = await c.stocktakes.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const filter = { location_id: command.location_id }
  const [items, locations, stocktakes, entries] = await Promise.all([
    c.items.readVersions(command.lines.map((line) => line.item_id)),
    c.locations.readVersions([command.location_id]),
    c.stocktakes.readAtLocations([command.location_id]),
    c.entries.readEntries(filter),
  ])
  const stocktake = InventoryStocktakeEntity.change(latest, command, {
    ...preparation,
    items,
    locations,
    stocktakes,
    entries,
  })
  if (typeof stocktake === "string") return stocktake
  return c.stocktakes.save(stocktake, key, [
    c.entries.requireCount(filter, entries.length),
    ...(stocktake.adjustment ? c.movements.prepare(stocktake.adjustment, key) : []),
  ])
}
