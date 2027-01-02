import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryBookValue } from "@open-base/core/inventory/inventory/domain/values/inventory-book.value"
import type { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"

type Props = Readonly<{ version: InventoryMovementChangeValue }>

/**
 * 入出庫の記録。有効日は今日より後にしない。品目はその日に版があり、単位は品目の単位と同じで、入庫は取扱中の品目に
 * 限る。置き場はその日に使用中に限る。確定した棚卸が数えた日までの増減は締めていて足せない。負の在庫を拒む品目では、
 * 足した後のどの日の終わりにも在庫が負にならないことを確かめる。過去の日付の記録も受け付け、その日から後の在庫で
 * 確かめる。
 */
export class InventoryMovementEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 人やAIが記録する入出庫。棚卸の差異の調整は棚卸の確定だけが作る。 */
  static record(command: InventoryMovementChangeValue, book: InventoryBookValue) {
    if (command.movement.kind === "adjustment" && command.movement.stocktake !== null) {
      return new ConflictError("inventory_stocktake_adjustment_reserved")
    }

    return InventoryMovementEntity.check(command, book)
  }

  /** 棚卸の確定が作る、棚卸の差異の調整。 */
  static fromStocktake(command: InventoryMovementChangeValue, book: InventoryBookValue) {
    return InventoryMovementEntity.check(command, book)
  }

  get id() {
    return this.version.id
  }

  /** 追記だけで版を足さないので、いつも最初の版になる。 */
  get revision() {
    return this.version.revision
  }

  /** 触れる品目と置き場の組。同じ組の増減が保存の時にも変わっていないことを確かめるために使う。 */
  get pairs() {
    return this.version.entriesAt("").map((entry) => ({
      item_id: entry.item_id,
      location_id: entry.location_id,
    }))
  }

  private static check(command: InventoryMovementChangeValue, book: InventoryBookValue) {
    if (command.effective_on > book.today) {
      return new ConflictError("inventory_movement_in_future")
    }

    for (const line of command.movement.lines) {
      if (line.serial_number && Math.abs(line.quantity) !== 1) {
        return new ConflictError("inventory_serial_quantity")
      }

      if (line.expires_on && !line.lot_number && !line.serial_number) {
        return new ConflictError("inventory_expiry_without_trace")
      }

      if (
        command.movement.kind === "issue" &&
        line.expires_on &&
        line.expires_on < command.effective_on
      ) {
        return new ConflictError("inventory_stock_expired")
      }
    }

    const entries = command.entriesAt("")

    for (const entry of entries) {
      const item = book.itemOn(entry.item_id, entry.unit, entry.effective_on)

      if (item instanceof ConflictError) {
        return item
      }

      if (entry.kind === "receipt" && item.status !== "active") {
        return new ConflictError("inventory_item_discontinued")
      }

      const location = book.activeLocationOn(entry.location_id, entry.effective_on)

      if (location instanceof ConflictError) {
        return location
      }

      if (book.isCounted(entry.location_id, entry.effective_on, entry.stocktake_id)) {
        return new ConflictError("inventory_period_counted")
      }
    }

    const rejecting = new Set(
      entries
        .filter((entry) => book.rejectsNegative(entry.item_id))
        .map((entry) => entry.balanceKey),
    )

    const next = new InventoryLedgerValue({ entries: [...book.ledger.entries, ...entries] })

    return next.hasNegativeBalance(rejecting)
      ? new ConflictError("inventory_on_hand_negative")
      : (next.traceConflict(entries) ?? new InventoryMovementEntity({ version: command }))
  }
}
