import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { InventoryLocationRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-location.repository"
import type { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import type { InventoryStocktakeRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-stocktake.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InventoryBookValue } from "@open-base/core/inventory/inventory/domain/values/inventory-book.value"
import { InventoryStocktakeEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-stocktake.entity"
import { InventoryStocktakeChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-stocktake-change.value"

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
    const command = new InventoryStocktakeChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      location_id: props.location_id,
      counted_on: props.counted_on,
      status: props.status,
      lines: props.lines,
      adjustment_id: props.adjustment_id,
      reason: props.reason,
    })

    const loaded = await this.deps.inventoryStocktakeRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const results = await Promise.all([
      this.deps.inventoryItemRepository.readVersions(command.lines.map((line) => line.item_id)),
      this.deps.inventoryLocationRepository.readVersions([command.location_id]),
      this.deps.inventoryStocktakeRepository.readAtLocations([command.location_id]),
      this.deps.inventoryEntryAdapter.readLedger({ location_id: command.location_id }),
    ])

    const book = new InventoryBookValue({
      today: props.today,
      items: results[0],
      locations: results[1],
      stocktakes: results[2],
      ledger: results[3],
    })

    const stocktake = loaded.latest
      ? loaded.latest.change(command, book)
      : InventoryStocktakeEntity.open(command, book)

    if (stocktake instanceof ApplicationError) {
      return stocktake
    }

    return this.deps.inventoryStocktakeRepository.save(
      stocktake,
      props.key,
      book.ledger.entries.length,
    )
  }
}
