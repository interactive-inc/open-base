type Props = Readonly<{
  movement_id: string
  line_index: number
  kind: "receipt" | "issue" | "transfer" | "adjustment"
  item_id: string
  location_id: string
  effective_on: string
  quantity: number
  unit: string
  unit_cost_yen: number | null
  stocktake_id: string | null
  recorded_at: string
  lot_number?: string | null
  serial_number?: string | null
  expires_on?: string | null
}>

/** 入出庫を品目と置き場ごとの増減に分けた一件。減は負の数量で持つ。 */
export class InventoryEntryValue {
  readonly movement_id
  readonly line_index
  readonly kind
  readonly item_id
  readonly location_id
  readonly effective_on
  readonly quantity
  readonly unit
  readonly unit_cost_yen
  readonly stocktake_id
  readonly recorded_at
  readonly lot_number
  readonly serial_number
  readonly expires_on

  constructor(props: Props) {
    this.movement_id = props.movement_id
    this.line_index = props.line_index
    this.kind = props.kind
    this.item_id = props.item_id
    this.location_id = props.location_id
    this.effective_on = props.effective_on
    this.quantity = props.quantity
    this.unit = props.unit
    this.unit_cost_yen = props.unit_cost_yen
    this.stocktake_id = props.stocktake_id
    this.recorded_at = props.recorded_at
    this.lot_number = props.lot_number ?? null
    this.serial_number = props.serial_number ?? null
    this.expires_on = props.expires_on ?? null
    Object.freeze(this)
  }

  /** 同じ置き場でも、ロットと個体、番号なしの在庫を分ける。 */
  get traceKey() {
    return JSON.stringify([this.balanceKey, this.lot_number, this.serial_number])
  }

  /** 在庫の数を求める、品目と置き場の組の鍵。 */
  get balanceKey() {
    return `${this.item_id}:${this.location_id}`
  }
}
