import {
  inventoryLocationCommandSchema,
  type InventoryLocationCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import { InventoryLocationEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-location.entity"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"

type Context = Readonly<{
  locations: Pick<InventoryLocationRepository, "load" | "save">
  entries: Pick<InventoryEntryAdapter, "readEntries" | "requireCount">
}>

/**
 * 置き場の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。閉鎖する版は置き場の増減を読んで
 * 在庫が残っていないことを確かめ、読んだ増減の数が保存の時にも変わっていないことを同じバッチで確かめる。
 */
export async function saveInventoryLocation(
  c: Context,
  input: InventoryLocationCommand,
  key: string,
) {
  const command = inventoryLocationCommandSchema.parse(input)
  const { replay, latest } = await c.locations.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const closing = command.status === "closed"
  const entries = closing ? await c.entries.readEntries({ location_id: command.id }) : []
  const location = InventoryLocationEntity.change(latest, command, { entries })
  if (typeof location === "string") return location
  return c.locations.save(
    location,
    key,
    closing ? [c.entries.requireCount({ location_id: command.id }, entries.length)] : [],
  )
}
