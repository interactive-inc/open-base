import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import { InventoryStocktakeChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-stocktake-change.value"

type Deps = Readonly<{
  inventoryStocktakeRepository: InventoryStocktakeRepository
  inventoryItemRepository: InventoryItemRepository
  inventoryLocationRepository: InventoryLocationRepository
  inventoryEntryAdapter: InventoryEntryAdapter
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  location_id: string
  counted_on: string
  status: "counting" | "fixed"
  lines: { item_id: string; counted_quantity: number; unit: string }[]
  adjustment_id: string | null
  reason: string
  key: string
  /** 会社の今日。 */
  today: string
}>

/**
 * 棚卸の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。置き場の版、棚卸、増減と、行の品目を
 * 読んで確かめる。確定の版では、数えた日の終わりの帳簿の数との差を棚卸の差異の調整として、棚卸の版より先に同じバッチに
 * 並べる。読んだ置き場の増減の数が保存の時にも変わっていないことも同じバッチで確かめる。
 */
export class RecordInventoryStocktake {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "today"])
    const loaded = await this.deps.inventoryStocktakeRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const filter = { location_id: props.location_id }

    const results = await Promise.all([
      this.deps.inventoryItemRepository.readVersions(props.lines.map((line) => line.item_id)),
      this.deps.inventoryLocationRepository.readVersions([props.location_id]),
      this.deps.inventoryStocktakeRepository.readAtLocations([props.location_id]),
      this.deps.inventoryEntryAdapter.readEntries(filter),
    ])

    const items = results[0]
    const locations = results[1]
    const stocktakes = results[2]
    const entries = results[3]

    const stocktake = InventoryStocktakeEntity.change(
      latest,
      new InventoryStocktakeChangeValue(change),
      {
        today: props.today,
        items,
        locations,
        stocktakes,
        entries,
      },
    )

    if (stocktake instanceof ApplicationError) {
      return stocktake
    }

    return this.deps.inventoryStocktakeRepository.save(stocktake, props.key, entries.length)
  }
}
