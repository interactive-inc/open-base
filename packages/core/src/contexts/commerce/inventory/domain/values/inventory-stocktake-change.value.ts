import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  location_id: string
  counted_on: string
  status: "fixed" | "counting"
  lines: { item_id: string; counted_quantity: number; unit: string }[]
  adjustment_id: string | null
  reason: string
}>
export type InventoryStocktakeCommand = Props

export class InventoryStocktakeChangeValue {
  readonly id
  readonly expected_revision
  readonly location_id
  readonly counted_on
  readonly status
  readonly lines
  readonly adjustment_id
  readonly reason

  constructor(props: Props) {
    const value = InventoryStocktakeChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.location_id = value.location_id
    this.counted_on = value.counted_on
    this.status = value.status
    this.lines = value.lines
    this.adjustment_id = value.adjustment_id
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 棚卸の状態。数えている途中と確定。確定した棚卸には確定の版だけを足し、数えている途中には戻さない。 */
  static readonly STATUSES = ["counting", "fixed"] as const

  /** 棚卸の一行。数えた数量は0以上の整数。 */
  static readonly lineSchema = z.strictObject({
    item_id: inventoryFieldsRules.id,
    counted_quantity: z.number().int().min(0).max(inventoryFieldsRules.MAX_QUANTITY),
    unit: inventoryFieldsRules.unitSchema,
  })

  /**
   * 置き場と日ごとの棚卸の版。数えた数量はその日の終わりの数を表す。置き場と日は最初の版から変えない。確定すると、
   * 帳簿の数との差を棚卸の差異の調整として同じバッチで足し、`adjustment_id` をその調整の識別子にする。確定の後の訂正は
   * 確定の版を足し、そのときの帳簿の数との差を新しい調整として足す。
   */
  static readonly schema = z
    .strictObject({
      id: inventoryFieldsRules.id,
      expected_revision: inventoryFieldsRules.revision,
      location_id: inventoryFieldsRules.id,
      counted_on: inventoryFieldsRules.date,
      status: z.enum(InventoryStocktakeChangeValue.STATUSES),
      lines: inventoryFieldsRules.oneLinePerItem(InventoryStocktakeChangeValue.lineSchema, 0),
      adjustment_id: inventoryFieldsRules.id.nullable(),
      reason: inventoryFieldsRules.text(1000),
    })
    .refine(
      (value) => (value.status === "fixed") === (value.adjustment_id !== null),
      "a fixed stocktake names its adjustment and a counting one does not",
    )
    .refine(
      (value) => value.status === "counting" || value.lines.length > 0,
      "a fixed stocktake counts at least one item",
    )
}
