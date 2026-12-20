import {
  inventoryItemCommandSchema,
  type InventoryItemCommand,
  type InventoryItemInput,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import {
  firstNegativeBalance,
  type InventoryEntry,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"

export type InventoryItemFailure =
  | "inventory_item_revision_conflict"
  | "inventory_item_effective_backward"
  | "inventory_item_identity_fixed"
  | "inventory_on_hand_negative"
  | "inventory_item_received_after_discontinued"

/**
 * 在庫の品目の版。商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。指す商品の版は進めてよい。
 * 負の在庫を拒む版は、記録済みの増減のどの日の終わりにも負の在庫が無いときだけ足せる。取扱終了の版は、その日から後の
 * 入庫が無いときだけ足せる。指す商品が実在するかは確かめず、合成側が商品の公開操作で確かめる。
 */
export class InventoryItemEntity {
  private constructor(readonly snapshot: Readonly<InventoryItemCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: InventoryItemCommand | null,
    input: InventoryItemInput,
    context: Readonly<{ entries: readonly InventoryEntry[] }>,
  ): InventoryItemEntity | InventoryItemFailure {
    const next = Object.freeze(inventoryItemCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "inventory_item_revision_conflict"
    if (previous && next.effective_on < previous.effective_on)
      return "inventory_item_effective_backward"
    if (previous && (previous.offering.id !== next.offering.id || previous.unit !== next.unit))
      return "inventory_item_identity_fixed"
    const own = context.entries.filter((entry) => entry.item_id === next.id)
    if (next.negative_on_hand === "reject" && firstNegativeBalance(own) !== null)
      return "inventory_on_hand_negative"
    if (
      next.status === "discontinued" &&
      own.some((entry) => entry.kind === "receipt" && entry.effective_on >= next.effective_on)
    )
      return "inventory_item_received_after_discontinued"
    return new InventoryItemEntity(next)
  }
}
