import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { InventoryBalanceValue } from "@open-base/core/inventory/inventory/domain/values/inventory-balance.value"
import { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"

type Props = Readonly<{
  id: string
  expected_revision: number
  status: "reserved" | "instructed" | "shipped" | "released"
  stock: Readonly<{
    item_id: string
    location_id: string
    order_line?: number
    quantity: number
    unit: string
    lot_number?: string
    serial_number?: string
    expires_on?: string
  }>
  order_id: string | null
  movement_id: string | null
  reason: string
  effective_on: string
}>

/** 一つの引当を一度だけ出荷か解除で終える。分納は引当を分ける。 */
export class InventoryDispatchEntity {
  readonly id
  readonly expected_revision
  readonly status
  readonly stock
  readonly order_id
  readonly movement_id
  readonly reason
  readonly effective_on

  constructor(props: Props) {
    this.id = props.id
    this.expected_revision = props.expected_revision
    this.status = props.status
    this.stock = Object.freeze({ ...props.stock })
    this.order_id = props.order_id
    this.movement_id = props.movement_id
    this.reason = props.reason
    this.effective_on = props.effective_on
    Object.freeze(this)
  }

  get revision() {
    return this.expected_revision + 1
  }

  /** 再送日は命令の一部に含めない。 */
  matches(other: InventoryDispatchEntity) {
    return sameJson(omitKeys(this, ["effective_on"]), omitKeys(other, ["effective_on"]))
  }

  refusal(previous: InventoryDispatchEntity | null, balance: InventoryBalanceValue | null) {
    if (this.expected_revision !== (previous?.revision ?? 0)) {
      return new ConflictError("inventory_dispatch_revision_conflict")
    }

    if (
      previous &&
      (this.order_id !== previous.order_id || !sameJson(this.stock, previous.stock))
    ) {
      return new ConflictError("inventory_dispatch_stock_fixed")
    }

    const permitted = !previous
      ? this.status === "reserved"
      : (previous.status === "reserved" &&
          (this.status === "instructed" || this.status === "released")) ||
        (previous.status === "instructed" &&
          (this.status === "shipped" || this.status === "released"))

    if (
      !permitted ||
      (this.status === "shipped") !== (this.movement_id !== null) ||
      (previous && this.effective_on < previous.effective_on)
    ) {
      return new ConflictError("inventory_dispatch_transition")
    }

    if (this.status === "released") {
      return null
    }

    if (this.stock.serial_number && this.stock.quantity !== 1) {
      return new ConflictError("inventory_serial_quantity")
    }

    if (this.stock.expires_on && this.stock.expires_on < this.effective_on) {
      return new ConflictError("inventory_stock_expired")
    }

    if (
      !balance ||
      balance.location_status !== "active" ||
      balance.item_id !== this.stock.item_id ||
      balance.location_id !== this.stock.location_id ||
      balance.lot_number !== (this.stock.lot_number ?? null) ||
      balance.serial_number !== (this.stock.serial_number ?? null) ||
      balance.unit !== this.stock.unit ||
      balance.expires_on !== (this.stock.expires_on ?? null) ||
      (previous
        ? balance.reserved < this.stock.quantity
        : balance.availableOn(this.effective_on) < this.stock.quantity)
    ) {
      return new ConflictError("inventory_unavailable")
    }

    return null
  }

  issue() {
    if (this.status !== "shipped" || !this.movement_id) {
      return null
    }

    return new InventoryMovementChangeValue({
      id: this.movement_id,
      expected_revision: 0,
      effective_on: this.effective_on,
      reason: this.reason,
      evidence: [],
      kind: "issue",
      order_id: this.order_id,
      location_id: this.stock.location_id,
      lines: [omitKeys(this.stock, ["location_id"])],
    })
  }
}
