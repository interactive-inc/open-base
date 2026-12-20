import {
  inventoryMovementCommandSchema,
  type InventoryMovementCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import {
  balanceKey,
  countedBy,
  entriesOf,
  firstNegativeBalance,
  versionOn,
  type InventoryEntry,
  type StoredInventoryItem,
  type StoredInventoryLocation,
  type StoredInventoryStocktake,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"

export type InventoryMovementFailure =
  | "inventory_movement_in_future"
  | "inventory_stocktake_adjustment_reserved"
  | "inventory_item_not_found"
  | "inventory_item_not_effective"
  | "inventory_item_discontinued"
  | "inventory_unit_mismatch"
  | "inventory_location_not_found"
  | "inventory_location_not_active"
  | "inventory_period_counted"
  | "inventory_on_hand_negative"

/** 入出庫を確かめるときに読む、記録済みの品目、置き場、棚卸と、触れる品目と置き場の組の増減。 */
export type InventoryMovementContext = Readonly<{
  today: string
  items: ReadonlyMap<string, readonly StoredInventoryItem[]>
  locations: ReadonlyMap<string, readonly StoredInventoryLocation[]>
  stocktakes: ReadonlyMap<string, readonly StoredInventoryStocktake[]>
  /** 触れる品目と置き場の組の、記録済みのすべての増減。 */
  entries: readonly InventoryEntry[]
}>

/**
 * 入出庫の記録。有効日は今日より後にしない。品目はその日に版があり、単位は品目の単位と同じで、入庫は取扱中の品目に
 * 限る。置き場はその日に使用中に限る。確定した棚卸が数えた日までの増減は締めていて足せない。負の在庫を拒む品目では、
 * 足した後のどの日の終わりにも在庫が負にならないことを確かめる。過去の日付の記録も受け付け、その日から後の在庫で
 * 確かめる。
 */
export class InventoryMovementEntity {
  private constructor(
    readonly snapshot: Readonly<InventoryMovementCommand>,
    readonly entries: readonly InventoryEntry[],
  ) {
    Object.freeze(this)
  }

  /** 人やAIが記録する入出庫。棚卸の差異の調整は棚卸の確定だけが作る。 */
  static record(
    input: InventoryMovementCommand,
    context: InventoryMovementContext,
  ): InventoryMovementEntity | InventoryMovementFailure {
    const next = Object.freeze(inventoryMovementCommandSchema.parse(input))
    if (next.kind === "adjustment" && next.stocktake !== null)
      return "inventory_stocktake_adjustment_reserved"
    return InventoryMovementEntity.check(next, context)
  }

  /** 棚卸の確定が作る、棚卸の差異の調整。 */
  static fromStocktake(
    input: InventoryMovementCommand,
    context: InventoryMovementContext,
  ): InventoryMovementEntity | InventoryMovementFailure {
    return InventoryMovementEntity.check(
      Object.freeze(inventoryMovementCommandSchema.parse(input)),
      context,
    )
  }

  private static check(
    next: Readonly<InventoryMovementCommand>,
    context: InventoryMovementContext,
  ): InventoryMovementEntity | InventoryMovementFailure {
    if (next.effective_on > context.today) return "inventory_movement_in_future"
    const entries = entriesOf(next, "")
    for (const entry of entries) {
      const items = context.items.get(entry.item_id)
      if (!items?.length) return "inventory_item_not_found"
      const item = versionOn(items, entry.effective_on)
      if (!item) return "inventory_item_not_effective"
      if (items[0]?.unit !== entry.unit) return "inventory_unit_mismatch"
      if (entry.kind === "receipt" && item.status !== "active") return "inventory_item_discontinued"
      const locations = context.locations.get(entry.location_id)
      if (!locations?.length) return "inventory_location_not_found"
      if (versionOn(locations, entry.effective_on)?.status !== "active")
        return "inventory_location_not_active"
      if (countedBy(context.stocktakes, entry.location_id, entry.effective_on, entry.stocktake_id))
        return "inventory_period_counted"
    }
    const rejecting = new Set(
      entries
        .filter((entry) => context.items.get(entry.item_id)?.at(-1)?.negative_on_hand === "reject")
        .map((entry) => balanceKey(entry.item_id, entry.location_id)),
    )
    if (firstNegativeBalance([...context.entries, ...entries], rejecting) !== null)
      return "inventory_on_hand_negative"
    return new InventoryMovementEntity(next, entries)
  }
}
