import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { InventoryValuationRules } from "@open-base/core/commerce/inventory/lib/valuation/inventory-valuation.rule"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  offering: { id: string; revision: number }
  name: string
  code: string | null
  unit: string
  valuation_method: "moving_average" | "total_average" | null
  status: "active" | "discontinued"
  effective_on: string
  negative_on_hand?: "reject" | "allow" | undefined
  reason?: string | undefined
}>
export type InventoryItemCommand = {
  id: string
  expected_revision: number
  offering: { id: string; revision: number }
  name: string
  code: string | null
  unit: string
  negative_on_hand: "reject" | "allow"
  valuation_method: "moving_average" | "total_average" | null
  status: "active" | "discontinued"
  effective_on: string
  reason?: string | undefined
}
export type InventoryItemInput = Props

export class InventoryItemChangeValue {
  readonly id
  readonly expected_revision
  readonly offering
  readonly name
  readonly code
  readonly unit
  readonly negative_on_hand
  readonly valuation_method
  readonly status
  readonly effective_on
  readonly reason

  constructor(props: Props) {
    const value = InventoryItemChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.offering = value.offering
    this.name = value.name
    this.code = value.code
    this.unit = value.unit
    this.negative_on_hand = value.negative_on_hand
    this.valuation_method = value.valuation_method
    this.status = value.status
    this.effective_on = value.effective_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 品目の状態。取扱中と取扱終了。取扱終了の日から後の入庫を受け付けず、残った在庫の出庫と調整は受け付ける。 */
  static readonly STATUSES = ["active", "discontinued"] as const

  /**
   * 在庫の数が負になる入出庫の扱い。既定は拒む（`reject`）。`allow` は、出庫を先に記録して入庫を後から記録する運用の
   * 品目だけに、版で明示して選ぶ。
   */
  static readonly NEGATIVE_POLICIES = ["reject", "allow"] as const

  /**
   * 在庫の品目の版。商品・サービスの識別子と版を指すだけで、商品の内容は読まない。指す商品が記録されていて、その版が
   * 実在するかは合成側が商品の公開操作で確かめる。商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。
   */
  static readonly schema = z.strictObject({
    id: inventoryFieldsRules.id,
    expected_revision: inventoryFieldsRules.revision,
    /** 指す商品・サービスの識別子と、この版を決めたときに確かめた商品の版。 */
    offering: z.strictObject({
      id: inventoryFieldsRules.id,
      revision: z.number().int().min(1).max(2147483647),
    }),
    /** 品目の名前。色や大きさなど、同じ商品の中で区別する名前を含めてよい。 */
    name: inventoryFieldsRules.text(200),
    code: inventoryFieldsRules.text(100).nullable(),
    unit: inventoryFieldsRules.unitSchema,
    negative_on_hand: z.enum(InventoryItemChangeValue.NEGATIVE_POLICIES).default("reject"),
    valuation_method: z.enum(InventoryValuationRules.INVENTORY_VALUATION_METHODS).nullable(),
    status: z.enum(InventoryItemChangeValue.STATUSES),
    effective_on: inventoryFieldsRules.date,
    /** 理由。省ける。書いたときは版に残す。 */
    reason: inventoryFieldsRules.text(1000).optional(),
  })
}
