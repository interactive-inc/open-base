import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  code: string | null
  status: "active" | "closed"
  effective_on: string
  reason?: string | undefined
}>
export type InventoryLocationCommand = Props

export class InventoryLocationChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly code
  readonly status
  readonly effective_on
  readonly reason

  constructor(props: Props) {
    const value = InventoryLocationChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.code = value.code
    this.status = value.status
    this.effective_on = value.effective_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 置き場の状態。使用中と閉鎖。閉鎖した日から後の入出庫を受け付けない。 */
  static readonly STATUSES = ["active", "closed"] as const

  /**
   * 倉庫や棚などの置き場の版。名前、任意の符号、状態を有効日とともに持つ。有効日は前の版より前にしない。閉鎖する版は、
   * その日の終わりにどの品目の在庫も0で、その日から後の入出庫が無いときだけ足せる。
   */
  static readonly schema = z.strictObject({
    id: inventoryFieldsRules.id,
    expected_revision: inventoryFieldsRules.revision,
    name: inventoryFieldsRules.text(200),
    code: inventoryFieldsRules.text(50).nullable(),
    status: z.enum(InventoryLocationChangeValue.STATUSES),
    effective_on: inventoryFieldsRules.date,
    /** 理由。省ける。書いたときは版に残す。 */
    reason: inventoryFieldsRules.text(1000).optional(),
  })
}
