import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InventoryStocktakeChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-stocktake-change.value"
import { InventoryMovementChangeValue } from "@open-base/core/commerce/inventory/domain/values/inventory-movement-change.value"
import {
  InventoryMovementEntity,
  type InventoryMovementContext,
} from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import { inventoryLedgerRules } from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

/** 棚卸を確かめるときに読む記録。`entries` は置き場の記録済みのすべての増減、`stocktakes` は置き場のすべての棚卸。 */
type InventoryStocktakeContext = InventoryMovementContext

/** 前の版のうち、次の版と照合する項目。 */
type PreviousStocktake = Readonly<{
  expected_revision: number
  location_id: string
  counted_on: string
  status: "counting" | "fixed"
  adjustment_id: string | null
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  locationId: string
  countedOn: string
  status: "fixed" | "counting"
  lines: { item_id: string; counted_quantity: number; unit: string }[]
  adjustmentId: string | null
  reason: string
  adjustment: InventoryMovementEntity | null
}>

/**
 * 置き場と日ごとの棚卸の版。置き場と数えた日は最初の版から変えず、同じ置き場と日の棚卸は一つだけ。確定した棚卸には
 * 確定の版だけを足す。確定する版は、数えた日が今日より後でなく、同じ置き場で後の日に確定した棚卸が無いときだけ足せる。
 * 数えた日の終わりの帳簿の数と数えた数との差を、棚卸の差異の調整として作る。差が無ければ調整を作らない。確定した後は
 * 数えた日までの増減を締め、訂正の版の調整だけを受け付ける。
 */
export class InventoryStocktakeEntity {
  readonly id
  readonly expectedRevision
  readonly locationId
  readonly countedOn
  readonly status
  readonly lines
  readonly adjustmentId
  readonly reason
  readonly adjustment

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.locationId = props.locationId
    this.countedOn = props.countedOn
    this.status = props.status
    this.lines = props.lines
    this.adjustmentId = props.adjustmentId
    this.reason = props.reason
    this.adjustment = props.adjustment
    Object.freeze(this)
  }

  static change(
    previous: PreviousStocktake | null,
    next: InventoryStocktakeChangeValue,
    context: InventoryStocktakeContext,
  ): InventoryStocktakeEntity | ConflictError {
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("inventory_stocktake_revision_conflict")
    }

    if (
      previous &&
      (previous.location_id !== next.location_id || previous.counted_on !== next.counted_on)
    ) {
      return new ConflictError("inventory_stocktake_identity_fixed")
    }

    // 差異の調整は記録済みの棚卸を指すので、数えている途中の版を先に残す。
    if (!previous && next.status === "fixed") {
      return new ConflictError("inventory_stocktake_first_revision_invalid")
    }

    if (previous?.status === "fixed" && next.status !== "fixed") {
      return new ConflictError("inventory_stocktake_fixed")
    }

    if (
      !previous &&
      [...context.stocktakes.values()].some((versions) =>
        versions.some(
          (version) =>
            version.id !== next.id &&
            version.location_id === next.location_id &&
            version.counted_on === next.counted_on,
        ),
      )
    ) {
      return new ConflictError("inventory_stocktake_duplicate")
    }

    const locations = context.locations.get(next.location_id)

    if (!locations?.length) {
      return new ConflictError("inventory_location_unavailable")
    }

    if (inventoryLedgerRules.versionOn(locations, next.counted_on)?.status !== "active") {
      return new ConflictError("inventory_location_not_active")
    }

    for (const line of next.lines) {
      const items = context.items.get(line.item_id)

      if (!items?.length) {
        return new ConflictError("inventory_item_unavailable")
      }

      if (!inventoryLedgerRules.versionOn(items, next.counted_on)) {
        return new ConflictError("inventory_item_not_effective")
      }

      if (items[0]?.unit !== line.unit) {
        return new ConflictError("inventory_unit_mismatch")
      }
    }

    if (next.status === "counting") {
      return new InventoryStocktakeEntity({
        id: next.id,
        expectedRevision: next.expected_revision,
        locationId: next.location_id,
        countedOn: next.counted_on,
        status: next.status,
        lines: next.lines,
        adjustmentId: next.adjustment_id,
        reason: next.reason,
        adjustment: null,
      })
    }

    if (next.counted_on > context.today) {
      return new ConflictError("inventory_stocktake_in_future")
    }

    if (
      inventoryLedgerRules.countedBy(context.stocktakes, next.location_id, next.counted_on, next.id)
    ) {
      return new ConflictError("inventory_stocktake_superseded")
    }

    if (previous?.adjustment_id === next.adjustment_id) {
      return new ConflictError("inventory_stocktake_adjustment_reused")
    }

    const book = inventoryLedgerRules.onHandOn(
      context.entries.filter((entry) => entry.location_id === next.location_id),
      next.counted_on,
    )

    const lines = next.lines.flatMap((line) => {
      const difference =
        line.counted_quantity -
        (book.get(inventoryLedgerRules.balanceKey(line.item_id, next.location_id)) ?? 0)

      return difference === 0
        ? []
        : [{ item_id: line.item_id, quantity: difference, unit: line.unit }]
    })

    if (lines.length === 0) {
      return new InventoryStocktakeEntity({
        id: next.id,
        expectedRevision: next.expected_revision,
        locationId: next.location_id,
        countedOn: next.counted_on,
        status: next.status,
        lines: next.lines,
        adjustmentId: next.adjustment_id,
        reason: next.reason,
        adjustment: null,
      })
    }

    const change = new InventoryMovementChangeValue({
      id: next.adjustment_id ?? "",
      expected_revision: 0,
      kind: "adjustment",
      location_id: next.location_id,
      cause: "count_difference",
      stocktake: { id: next.id, revision: next.expected_revision + 1 },
      effective_on: next.counted_on,
      reason: next.reason,
      evidence: [],
      lines,
    })

    const adjustment = InventoryMovementEntity.fromStocktake(change, context)

    if (adjustment instanceof ApplicationError) {
      return adjustment
    }

    return new InventoryStocktakeEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      locationId: next.location_id,
      countedOn: next.counted_on,
      status: next.status,
      lines: next.lines,
      adjustmentId: next.adjustment_id,
      reason: next.reason,
      adjustment,
    })
  }
}
