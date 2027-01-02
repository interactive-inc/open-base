import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { InventoryItemEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-item.entity"
import { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"

type Deps = Readonly<{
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
  /** 指す商品の版が台帳にあり、物品の種別か。 */
  isOfferingRegistered: boolean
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
    const command = new InventoryItemChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      offering: props.offering,
      name: props.name,
      code: props.code,
      unit: props.unit,
      negative_on_hand: props.negative_on_hand,
      valuation_method: props.valuation_method,
      status: props.status,
      effective_on: props.effective_on,
      reason: props.reason,
    })

    const loaded = await this.deps.inventoryItemRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!props.isOfferingRegistered) {
      return new ConflictError("inventory_offering_unavailable")
    }

    const ledger = loaded.latest
      ? await this.deps.inventoryEntryAdapter.readLedger({ item_id: command.id })
      : new InventoryLedgerValue({ entries: [] })

    const item = loaded.latest
      ? loaded.latest.change(command, ledger)
      : InventoryItemEntity.open(command)

    if (item instanceof ApplicationError) {
      return item
    }

    return this.deps.inventoryItemRepository.save(item, props.key, ledger.entries.length)
  }
}
