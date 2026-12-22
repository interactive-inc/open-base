import { ConflictError } from "@open-base/core/lib/errors"
import {
  InventoryLocationChangeValue,
  type InventoryLocationCommand,
} from "@open-base/core/commerce/inventory/domain/values/inventory-location-change.value"
import {
  type InventoryEntry,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  code: string | null
  status: "active" | "closed"
  effectiveOn: string
  reason: string | undefined
}>

/**
 * 置き場の版。有効日は前の版より前にしない。閉鎖する版は、閉鎖する日から後の増減が無く、閉鎖する日の終わりにどの品目の
 * 在庫も0のときだけ足せる。閉鎖した置き場を後の版で使用中に戻してよい。
 */
export class InventoryLocationEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly code
  readonly status
  readonly effectiveOn
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.code = props.code
    this.status = props.status
    this.effectiveOn = props.effectiveOn
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: InventoryLocationCommand | null,
    input: InventoryLocationCommand,
    context: Readonly<{ entries: readonly InventoryEntry[] }>,
  ): InventoryLocationEntity | ConflictError {
    const next = new InventoryLocationChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("inventory_location_revision_conflict")
    }

    if (previous && next.effective_on < previous.effective_on) {
      return new ConflictError("inventory_location_effective_backward")
    }

    if (next.status === "closed") {
      const own = context.entries.filter((entry) => entry.location_id === next.id)

      if (own.some((entry) => entry.effective_on >= next.effective_on)) {
        return new ConflictError("inventory_location_not_empty")
      }

      if (
        [...inventoryLedgerRules.onHandOn(own, next.effective_on).values()].some(
          (quantity) => quantity !== 0,
        )
      ) {
        return new ConflictError("inventory_location_not_empty")
      }
    }

    return new InventoryLocationEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      name: next.name,
      code: next.code,
      status: next.status,
      effectiveOn: next.effective_on,
      reason: next.reason,
    })
  }
}
