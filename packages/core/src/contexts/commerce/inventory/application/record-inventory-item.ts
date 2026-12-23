import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { IsProductRevisionRegistered } from "@open-base/core/catalog/offering/interface/queries/is-product-revision-registered"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryItemEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-item.entity"
import { InventoryItemChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-item-change.value"

type Deps = Readonly<{
  inventoryItemRepository: InventoryItemRepository
  inventoryEntryAdapter: InventoryEntryAdapter
  isProductRevisionRegistered: IsProductRevisionRegistered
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
 * 在庫の品目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。指す商品の版が
 * 台帳にある物品かを確かめる。二つ目からの版は品目の増減を
 * 読んで負の在庫と取扱終了の後の入庫を確かめ、読んだ増減の数が保存の時にも変わっていないことを同じバッチで確かめる。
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

    if (replay) {
      return sameJson(replay.snapshot, command)
        ? { id: command.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (
      !(await this.deps.isProductRevisionRegistered.execute({
        id: command.offering.id,
        revision: command.offering.revision,
      }))
    ) {
      return new ConflictError("inventory_offering_unavailable")
    }

    const entries = latest
      ? await this.deps.inventoryEntryAdapter.readEntries({ item_id: command.id })
      : []

    const item = InventoryItemEntity.change(latest, new InventoryItemChangeValue(command), {
      entries,
    })

    if (item instanceof ApplicationError) {
      return item
    }

    return this.deps.inventoryItemRepository.save(item, props.key, entries.length)
  }
}
