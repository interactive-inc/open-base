import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryItemChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-item-change.value"
import {
  type InventoryEntry,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

/** 前の版のうち、次の版と照合する項目。 */
type PreviousItem = Readonly<{
  expected_revision: number
  offering: Readonly<{ id: string }>
  unit: string
  effective_on: string
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  offering: { id: string; revision: number }
  name: string
  code: string | null
  unit: string
  negativeOnHand: "reject" | "allow"
  valuationMethod: "moving_average" | "total_average" | null
  status: "active" | "discontinued"
  effectiveOn: string
  reason: string | undefined
}>

/**
 * 在庫の品目の版。商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。指す商品の版は進めてよい。
 * 負の在庫を拒む版は、記録済みの増減のどの日の終わりにも負の在庫が無いときだけ足せる。取扱終了の版は、その日から後の
 * 入庫が無いときだけ足せる。指す商品が実在するかは確かめず、合成側が商品の公開操作で確かめる。
 */
export class InventoryItemEntity {
  readonly id
  readonly expectedRevision
  readonly offering
  readonly name
  readonly code
  readonly unit
  readonly negativeOnHand
  readonly valuationMethod
  readonly status
  readonly effectiveOn
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.offering = props.offering
    this.name = props.name
    this.code = props.code
    this.unit = props.unit
    this.negativeOnHand = props.negativeOnHand
    this.valuationMethod = props.valuationMethod
    this.status = props.status
    this.effectiveOn = props.effectiveOn
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: PreviousItem | null,
    next: InventoryItemChangeValue,
    context: Readonly<{ entries: readonly InventoryEntry[] }>,
  ): InventoryItemEntity | ConflictError {
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("inventory_item_revision_conflict")
    }

    if (previous && next.effective_on < previous.effective_on) {
      return new ConflictError("inventory_item_effective_backward")
    }

    if (previous && (previous.offering.id !== next.offering.id || previous.unit !== next.unit)) {
      return new ConflictError("inventory_item_identity_fixed")
    }

    const own = context.entries.filter((entry) => entry.item_id === next.id)

    if (
      next.negative_on_hand === "reject" &&
      inventoryLedgerRules.firstNegativeBalance(own) !== null
    ) {
      return new ConflictError("inventory_on_hand_negative")
    }

    if (
      next.status === "discontinued" &&
      own.some((entry) => entry.kind === "receipt" && entry.effective_on >= next.effective_on)
    ) {
      return new ConflictError("inventory_item_received_after_discontinued")
    }

    return new InventoryItemEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      offering: next.offering,
      name: next.name,
      code: next.code,
      unit: next.unit,
      negativeOnHand: next.negative_on_hand,
      valuationMethod: next.valuation_method,
      status: next.status,
      effectiveOn: next.effective_on,
      reason: next.reason,
    })
  }
}
