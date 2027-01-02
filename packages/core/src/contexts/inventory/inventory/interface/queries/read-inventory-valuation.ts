import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryItemRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-item.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  item_id: string
  as_of: string
  period_starts_on: string | null
  opening_amount_yen: number | null
}>

/**
 * 品目の評価を求める。方法はその日に有効な品目の版が決め、版に方法が無ければ評価しない。移動平均法はその日の終わりの
 * 在庫と金額、総平均法は期の最初の日からその日までを期として期末の在庫と金額を返す。数量と単価は記録した値だけを使い、
 * 結果に当てた規則の版と品目の版を残す。読んだ品目の識別子と版を監査に残す。
 */
export class ReadInventoryValuation {
  constructor(
    c: Context,
    private readonly sources: Readonly<{
      inventoryItemRepository: InventoryItemRepository
      inventoryEntryAdapter: InventoryEntryAdapter
    }> = {
      inventoryItemRepository: new InventoryItemRepository(c),
      inventoryEntryAdapter: new InventoryEntryAdapter(c),
    },
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const itemId = props.item_id.toLowerCase()

    if (props.period_starts_on !== null && props.period_starts_on > props.as_of) {
      throw new RangeError("the period starts on or before the date")
    }

    const versions = await this.sources.inventoryItemRepository.readVersions([itemId])

    if (versions.length === 0) {
      return new NotFoundError("inventory_item_not_found")
    }

    const item = versions
      .toSorted((left, right) => left.revision - right.revision)
      .findLast((version) => version.version.effective_on <= props.as_of)

    if (!item) {
      return new ConflictError("inventory_item_not_effective")
    }

    if (item.version.valuation_method === null) {
      return new ConflictError("inventory_valuation_method_unset")
    }

    if (item.version.valuation_method === "total_average" && props.period_starts_on === null) {
      return new ConflictError("inventory_valuation_period_required")
    }

    const ledger = await this.sources.inventoryEntryAdapter.readLedger({ item_id: itemId })

    const valuation =
      item.version.valuation_method === "moving_average"
        ? ledger.valueByMovingAverage(props.as_of, props.period_starts_on)
        : ledger.valueByTotalAverage({
            starts_on: props.period_starts_on ?? props.as_of,
            ends_on: props.as_of,
            opening_amount_yen: props.opening_amount_yen,
          })

    if (valuation instanceof ConflictError) {
      return valuation
    }

    await this.sources.inventoryItemRepository.disclose([{ id: item.id, revision: item.revision }])

    return {
      item_id: item.id,
      item_revision: item.revision,
      as_of: props.as_of,
      period_starts_on:
        item.version.valuation_method === "total_average" ? props.period_starts_on : null,
      unit: item.version.unit,
      ...valuation,
    }
  }
}
