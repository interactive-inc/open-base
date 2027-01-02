import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"
import type { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import type { InventoryLocationChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-location-change.value"
import type { InventoryStocktakeChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-stocktake-change.value"

type Props = Readonly<{
  /** 会社の今日。 */
  today: string
  /** 行の品目のすべての版。 */
  items: readonly Readonly<{ version: InventoryItemChangeValue }>[]
  /** 触れる置き場のすべての版。 */
  locations: readonly Readonly<{ version: InventoryLocationChangeValue }>[]
  /** 触れる置き場のすべての棚卸のすべての版。 */
  stocktakes: readonly Readonly<{ version: InventoryStocktakeChangeValue }>[]
  /** 触れる品目と置き場の組の、記録済みのすべての増減。 */
  ledger: InventoryLedgerValue
}>

/**
 * 入出庫と棚卸を確かめるときに読む、記録済みの品目、置き場、棚卸、増減。
 * 版は版の番号の昇順で、有効日は前の版より前にならない。各版は次の版の有効日の前日まで有効で、同じ有効日の版が続くときは
 * 後の版を当てる。
 */
export class InventoryBookValue {
  readonly today
  readonly ledger
  private readonly items
  private readonly locations
  private readonly stocktakes

  constructor(props: Props) {
    this.today = props.today
    this.ledger = props.ledger
    this.items = InventoryBookValue.group(props.items)
    this.locations = InventoryBookValue.group(props.locations)
    this.stocktakes = InventoryBookValue.group(props.stocktakes)
    Object.freeze(this)
  }

  /** ある日に有効な品目の版。品目が無い、その日に版が無い、単位が違うときは理由を返す。 */
  itemOn(itemId: string, unit: string, date: string) {
    const versions = this.items.get(itemId)

    if (!versions) {
      return new ConflictError("inventory_item_unavailable")
    }

    const item = versions.findLast((version) => version.effective_on <= date)

    if (!item) {
      return new ConflictError("inventory_item_not_effective")
    }

    return item.unit === unit ? item : new ConflictError("inventory_unit_mismatch")
  }

  /** ある日に使用中の置き場の版。置き場が無いか、その日に使用中でなければ理由を返す。 */
  activeLocationOn(locationId: string, date: string) {
    const versions = this.locations.get(locationId)

    if (!versions) {
      return new ConflictError("inventory_location_unavailable")
    }

    const location = versions.findLast((version) => version.effective_on <= date)

    return location?.status === "active"
      ? location
      : new ConflictError("inventory_location_not_active")
  }

  /** 品目が負の在庫を拒むか。最新の版で決める。 */
  rejectsNegative(itemId: string) {
    return this.items.get(itemId)?.at(-1)?.negative_on_hand === "reject"
  }

  /** 同じ置き場と日の、別の棚卸があるか。 */
  hasOtherStocktake(stocktake: InventoryStocktakeChangeValue) {
    return [...this.stocktakes.values()].some((versions) =>
      versions.some(
        (version) =>
          version.id !== stocktake.id &&
          version.location_id === stocktake.location_id &&
          version.counted_on === stocktake.counted_on,
      ),
    )
  }

  /**
   * 置き場とある日の増減を、確定した棚卸が締めているか。置き場で確定した棚卸のうち、数えた日がその日以後のものがあれば
   * 締めている。訂正の調整は自分の棚卸の識別子を持ち、その棚卸には締められない。
   */
  isCounted(locationId: string, date: string, ownStocktakeId: string | null) {
    return [...this.stocktakes.values()].some((versions) => {
      const current = versions.at(-1)

      return (
        current?.id !== ownStocktakeId &&
        current?.location_id === locationId &&
        current.status === "fixed" &&
        current.counted_on >= date
      )
    })
  }

  /** 版を識別子ごとに、版の昇順でまとめる。 */
  private static group<T extends Readonly<{ id: string; revision: number }>>(
    records: readonly Readonly<{ version: T }>[],
  ) {
    const grouped = new Map<string, T[]>()

    for (const record of records.toSorted(
      (left, right) => left.version.revision - right.version.revision,
    )) {
      const versions = grouped.get(record.version.id) ?? []

      versions.push(record.version)
      grouped.set(record.version.id, versions)
    }

    return grouped
  }
}
