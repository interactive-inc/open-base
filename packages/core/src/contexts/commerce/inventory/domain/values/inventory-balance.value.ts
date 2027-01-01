type Props = Readonly<{
  item_id: string
  item_revision: number
  location_id: string
  location_status: string | null
  quantity: number
  reserved: number
  unit: string
  lot_number: string | null
  serial_number: string | null
  expires_on: string | null
}>

/** 品目、置き場、ロット、個体に対応する実数と引当数。期限当日まで出荷できる。 */
export class InventoryBalanceValue {
  readonly item_id
  readonly item_revision
  readonly location_id
  readonly location_status
  readonly quantity
  readonly reserved
  readonly unit
  readonly lot_number
  readonly serial_number
  readonly expires_on

  constructor(props: Props) {
    this.item_id = props.item_id
    this.item_revision = props.item_revision
    this.location_id = props.location_id
    this.location_status = props.location_status
    this.quantity = props.quantity
    this.reserved = props.reserved
    this.unit = props.unit
    this.lot_number = props.lot_number
    this.serial_number = props.serial_number
    this.expires_on = props.expires_on
    Object.freeze(this)
  }

  availableOn(day: string) {
    if (this.location_status !== "active" || (this.expires_on && this.expires_on < day)) {
      return 0
    }

    return Math.max(0, this.quantity - this.reserved)
  }
}
