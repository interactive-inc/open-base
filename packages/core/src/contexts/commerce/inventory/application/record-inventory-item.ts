import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InventoryItemEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-item.entity"

type Deps = Readonly<{
  references?: readonly WriteEffect[]
  inventoryItemRepository: InventoryItemRepository
  inventoryEntryAdapter: InventoryEntryAdapter
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  offering: { id: string; revision: number }
  name: string
  code: string | null
  unit: string
  valuation_method: "moving_average" | "total_average" | null
  status: "active" | "discontinued"
  effective_on: string
  negative_on_hand?: "reject" | "allow" | undefined
  reason?: string | undefined
  key: string
}>

/**
 * 在庫の品目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。二つ目からの版は品目の増減を
 * 読んで負の在庫と取扱終了の後の入庫を確かめ、読んだ増減の数が保存の時にも変わっていないことを同じバッチで確かめる。
 * 指す商品の識別子と版が実在するかは、合成側が商品の公開操作で確かめ、その文を `references` に渡す。
 */
export class RecordInventoryItem {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = {
      ...omitKeys(props, ["key"]),
      negative_on_hand: props.negative_on_hand ?? "reject",
    }
    const loaded = await this.deps.inventoryItemRepository.load(command.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, command)
        ? { id: command.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const entries = latest
      ? await this.deps.inventoryEntryAdapter.readEntries({ item_id: command.id })
      : []
    const item = InventoryItemEntity.change(latest, command, { entries })
    if (item instanceof ApplicationError) return item
    return this.deps.inventoryItemRepository.save(item, props.key, [
      ...(this.deps.references ?? []),
      ...(latest
        ? [this.deps.inventoryEntryAdapter.requireCount({ item_id: command.id }, entries.length)]
        : []),
    ])
  }
}
