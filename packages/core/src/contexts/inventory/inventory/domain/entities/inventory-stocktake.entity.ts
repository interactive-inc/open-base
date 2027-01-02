import { ConflictError } from "@open-base/core/lib/errors"
import type { InventoryBookValue } from "@open-base/core/inventory/inventory/domain/values/inventory-book.value"
import type { InventoryStocktakeChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-stocktake-change.value"
import { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"
import { InventoryMovementEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-movement.entity"

type Props = Readonly<{
  version: InventoryStocktakeChangeValue
  /** この版と同じバッチで足す棚卸の差異の調整。差が無い版と、保存済みの版では null。 */
  adjustment: InventoryMovementEntity | null
}>

/** 調整の一行の数量の上限。 */
const MAX_QUANTITY = 1_000_000_000_000

/**
 * 置き場と日ごとの棚卸の版。置き場と数えた日は最初の版から変えず、同じ置き場と日の棚卸は一つだけ。確定した棚卸には
 * 確定の版だけを足す。確定する版は、数えた日が今日より後でなく、同じ置き場で後の日に確定した棚卸が無いときだけ足せる。
 * 数えた日の終わりの帳簿の数と数えた数との差を、棚卸の差異の調整として作る。差が無ければ調整を作らない。確定した後は
 * 数えた日までの増減を締め、訂正の版の調整だけを受け付ける。
 */
export class InventoryStocktakeEntity {
  readonly version
  readonly adjustment

  constructor(props: Props) {
    this.version = props.version
    this.adjustment = props.adjustment
    Object.freeze(this)
  }

  /** 最初の版。差異の調整は記録済みの棚卸を指すので、数えている途中の版を先に残す。 */
  static open(command: InventoryStocktakeChangeValue, book: InventoryBookValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("inventory_stocktake_revision_conflict")
    }

    if (command.status === "fixed") {
      return new ConflictError("inventory_stocktake_first_revision_invalid")
    }

    if (book.hasOtherStocktake(command)) {
      return new ConflictError("inventory_stocktake_duplicate")
    }

    return (
      InventoryStocktakeEntity.refusal(command, book) ??
      new InventoryStocktakeEntity({ version: command, adjustment: null })
    )
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。確定する版では、数えた日の終わりの帳簿の数との差を調整にする。 */
  change(command: InventoryStocktakeChangeValue, book: InventoryBookValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("inventory_stocktake_revision_conflict")
    }

    if (
      command.location_id !== this.version.location_id ||
      command.counted_on !== this.version.counted_on
    ) {
      return new ConflictError("inventory_stocktake_identity_fixed")
    }

    if (this.version.status === "fixed" && command.status !== "fixed") {
      return new ConflictError("inventory_stocktake_fixed")
    }

    const refusal = InventoryStocktakeEntity.refusal(command, book)

    if (refusal) {
      return refusal
    }

    if (command.status === "counting") {
      return new InventoryStocktakeEntity({ version: command, adjustment: null })
    }

    if (command.counted_on > book.today) {
      return new ConflictError("inventory_stocktake_in_future")
    }

    if (book.isCounted(command.location_id, command.counted_on, command.id)) {
      return new ConflictError("inventory_stocktake_superseded")
    }

    if (this.version.adjustment_id === command.adjustment_id) {
      return new ConflictError("inventory_stocktake_adjustment_reused")
    }

    const adjustment = InventoryStocktakeEntity.adjust(command, book)

    return adjustment instanceof ConflictError
      ? adjustment
      : new InventoryStocktakeEntity({ version: command, adjustment })
  }

  /** 数えた日に使用中の置き場と、その日に版のある品目だけを数えているかを確かめる。 */
  private static refusal(command: InventoryStocktakeChangeValue, book: InventoryBookValue) {
    const location = book.activeLocationOn(command.location_id, command.counted_on)

    if (location instanceof ConflictError) {
      return location
    }

    for (const line of command.lines) {
      const item = book.itemOn(line.item_id, line.unit, command.counted_on)

      if (item instanceof ConflictError) {
        return item
      }
    }

    return null
  }

  /** 数えた数と帳簿の数との差の調整。差が無ければ null。 */
  private static adjust(command: InventoryStocktakeChangeValue, book: InventoryBookValue) {
    const onHand = book.ledger.onHandOn(command.counted_on)

    const lines = command.lines
      .map((line) => ({
        item_id: line.item_id,
        quantity:
          line.counted_quantity - (onHand.get(`${line.item_id}:${command.location_id}`) ?? 0),
        unit: line.unit,
      }))
      .filter((line) => line.quantity !== 0)

    if (lines.length === 0) {
      return null
    }

    // 品目の合計だけでは、差がどのロットや個体に属するかを決められない。
    const different = new Set(lines.map((line) => line.item_id))

    if (
      book.ledger.entries.some(
        (entry) =>
          entry.location_id === command.location_id &&
          entry.effective_on <= command.counted_on &&
          different.has(entry.item_id) &&
          (entry.lot_number || entry.serial_number),
      )
    ) {
      return new ConflictError("inventory_stocktake_trace_required")
    }

    if (lines.some((line) => Math.abs(line.quantity) > MAX_QUANTITY)) {
      return new ConflictError("inventory_stocktake_difference_out_of_range")
    }

    return InventoryMovementEntity.fromStocktake(
      new InventoryMovementChangeValue({
        id: command.adjustment_id ?? "",
        expected_revision: 0,
        kind: "adjustment",
        location_id: command.location_id,
        cause: "count_difference",
        stocktake: { id: command.id, revision: command.revision },
        effective_on: command.counted_on,
        reason: command.reason,
        evidence: [],
        lines,
      }),
      book,
    )
  }
}
