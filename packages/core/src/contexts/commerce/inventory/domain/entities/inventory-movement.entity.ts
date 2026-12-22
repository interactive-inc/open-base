import {
  InventoryMovementChangeValue,
  type InventoryMovementCommand,
} from "@open-base/core/commerce/inventory/domain/values/inventory-movement-change.value"
import {
  type InventoryEntry,
  type StoredInventoryItem,
  type StoredInventoryLocation,
  type StoredInventoryStocktake,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"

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

type Props = Readonly<{
  id: string
  expectedRevision: 0
  effectiveOn: string
  reason: string
  evidence: (
    | { type: "attachment"; attachment_id: string; sha256: string }
    | { type: "document"; description: string }
  )[]
  movement:
    | {
        kind: "receipt"
        locationId: string
        purchaseId: string | null
        lines: { item_id: string; quantity: number; unit: string; unit_cost_yen: number | null }[]
      }
    | {
        kind: "issue"
        locationId: string
        orderId: string | null
        lines: { item_id: string; quantity: number; unit: string }[]
      }
    | {
        kind: "transfer"
        fromLocationId: string
        toLocationId: string
        lines: { item_id: string; quantity: number; unit: string }[]
      }
    | {
        kind: "adjustment"
        locationId: string
        cause: "other" | "count_difference" | "damage" | "loss" | "found"
        stocktake: { id: string; revision: number } | null
        lines: { item_id: string; quantity: number; unit: string }[]
      }
  entries: readonly InventoryEntry[]
}>

/**
 * 入出庫の記録。有効日は今日より後にしない。品目はその日に版があり、単位は品目の単位と同じで、入庫は取扱中の品目に
 * 限る。置き場はその日に使用中に限る。確定した棚卸が数えた日までの増減は締めていて足せない。負の在庫を拒む品目では、
 * 足した後のどの日の終わりにも在庫が負にならないことを確かめる。過去の日付の記録も受け付け、その日から後の在庫で
 * 確かめる。
 */
export class InventoryMovementEntity {
  readonly id
  readonly expectedRevision
  readonly effectiveOn
  readonly reason
  readonly evidence
  readonly movement
  readonly entries

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.effectiveOn = props.effectiveOn
    this.reason = props.reason
    this.evidence = props.evidence
    this.movement = props.movement
    this.entries = props.entries
    Object.freeze(this)
  }

  /** 人やAIが記録する入出庫。棚卸の差異の調整は棚卸の確定だけが作る。 */
  static record(
    input: InventoryMovementCommand,
    context: InventoryMovementContext,
  ): InventoryMovementEntity | InventoryMovementFailure {
    const next = new InventoryMovementChangeValue(input)
    if (next.movement.kind === "adjustment" && next.movement.stocktake !== null)
      return "inventory_stocktake_adjustment_reserved"
    return InventoryMovementEntity.check(next, context)
  }

  /** 棚卸の確定が作る、棚卸の差異の調整。 */
  static fromStocktake(
    input: InventoryMovementCommand,
    context: InventoryMovementContext,
  ): InventoryMovementEntity | InventoryMovementFailure {
    return InventoryMovementEntity.check(new InventoryMovementChangeValue(input), context)
  }

  private static check(
    change: InventoryMovementChangeValue,
    context: InventoryMovementContext,
  ): InventoryMovementEntity | InventoryMovementFailure {
    const next = change.movement
    if (change.effective_on > context.today) return "inventory_movement_in_future"
    const entries = inventoryLedgerRules.entriesOf(next, "")
    for (const entry of entries) {
      const items = context.items.get(entry.item_id)
      if (!items?.length) return "inventory_item_not_found"
      const item = inventoryLedgerRules.versionOn(items, entry.effective_on)
      if (!item) return "inventory_item_not_effective"
      if (items[0]?.unit !== entry.unit) return "inventory_unit_mismatch"
      if (entry.kind === "receipt" && item.status !== "active") return "inventory_item_discontinued"
      const locations = context.locations.get(entry.location_id)
      if (!locations?.length) return "inventory_location_not_found"
      if (inventoryLedgerRules.versionOn(locations, entry.effective_on)?.status !== "active")
        return "inventory_location_not_active"
      if (
        inventoryLedgerRules.countedBy(
          context.stocktakes,
          entry.location_id,
          entry.effective_on,
          entry.stocktake_id,
        )
      )
        return "inventory_period_counted"
    }
    const rejecting = new Set(
      entries
        .filter((entry) => context.items.get(entry.item_id)?.at(-1)?.negative_on_hand === "reject")
        .map((entry) => inventoryLedgerRules.balanceKey(entry.item_id, entry.location_id)),
    )
    if (
      inventoryLedgerRules.firstNegativeBalance([...context.entries, ...entries], rejecting) !==
      null
    )
      return "inventory_on_hand_negative"
    return new InventoryMovementEntity({
      id: change.id,
      expectedRevision: change.expected_revision,
      effectiveOn: change.effective_on,
      reason: change.reason,
      evidence: change.evidence,
      movement:
        next.kind === "receipt"
          ? {
              kind: next.kind,
              locationId: next.location_id,
              purchaseId: next.purchase_id,
              lines: next.lines,
            }
          : next.kind === "issue"
            ? {
                kind: next.kind,
                locationId: next.location_id,
                orderId: next.order_id,
                lines: next.lines,
              }
            : next.kind === "transfer"
              ? {
                  kind: next.kind,
                  fromLocationId: next.from_location_id,
                  toLocationId: next.to_location_id,
                  lines: next.lines,
                }
              : {
                  kind: next.kind,
                  locationId: next.location_id,
                  cause: next.cause,
                  stocktake: next.stocktake,
                  lines: next.lines,
                },
      entries,
    })
  }
}
