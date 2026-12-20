import {
  inventoryItemCommandSchema,
  type InventoryItemInput,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import { InventoryItemEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-item.entity"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"

type Context = Readonly<{
  items: Pick<InventoryItemRepository, "load" | "save">
  entries: Pick<InventoryEntryAdapter, "readEntries" | "requireCount">
}>

/**
 * 在庫の品目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。二つ目からの版は品目の増減を
 * 読んで負の在庫と取扱終了の後の入庫を確かめ、読んだ増減の数が保存の時にも変わっていないことを同じバッチで確かめる。
 * 指す商品の識別子と版が実在するかは、合成側が商品の公開操作で確かめ、その文を `references` に渡す。
 */
export async function saveInventoryItem(
  c: Context,
  input: InventoryItemInput,
  key: string,
  references: readonly D1PreparedStatement[] = [],
) {
  const command = inventoryItemCommandSchema.parse(input)
  const { replay, latest } = await c.items.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const entries = latest ? await c.entries.readEntries({ item_id: command.id }) : []
  const item = InventoryItemEntity.change(latest, command, { entries })
  if (typeof item === "string") return item
  return c.items.save(item, key, [
    ...references,
    ...(latest ? [c.entries.requireCount({ item_id: command.id }, entries.length)] : []),
  ])
}
