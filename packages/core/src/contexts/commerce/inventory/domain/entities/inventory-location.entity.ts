import {
  inventoryLocationCommandSchema,
  type InventoryLocationCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import {
  onHandOn,
  type InventoryEntry,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"

export type InventoryLocationFailure =
  | "inventory_location_revision_conflict"
  | "inventory_location_effective_backward"
  | "inventory_location_not_empty"

/**
 * 置き場の版。有効日は前の版より前にしない。閉鎖する版は、閉鎖する日から後の増減が無く、閉鎖する日の終わりにどの品目の
 * 在庫も0のときだけ足せる。閉鎖した置き場を後の版で使用中に戻してよい。
 */
export class InventoryLocationEntity {
  private constructor(readonly snapshot: Readonly<InventoryLocationCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: InventoryLocationCommand | null,
    input: InventoryLocationCommand,
    context: Readonly<{ entries: readonly InventoryEntry[] }>,
  ): InventoryLocationEntity | InventoryLocationFailure {
    const next = Object.freeze(inventoryLocationCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "inventory_location_revision_conflict"
    if (previous && next.effective_on < previous.effective_on)
      return "inventory_location_effective_backward"
    if (next.status === "closed") {
      const own = context.entries.filter((entry) => entry.location_id === next.id)
      if (own.some((entry) => entry.effective_on >= next.effective_on))
        return "inventory_location_not_empty"
      if ([...onHandOn(own, next.effective_on).values()].some((quantity) => quantity !== 0))
        return "inventory_location_not_empty"
    }
    return new InventoryLocationEntity(next)
  }
}
