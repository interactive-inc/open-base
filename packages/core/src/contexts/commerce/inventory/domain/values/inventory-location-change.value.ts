import { sameJson } from "@open-base/core/lib/utils"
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

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)

/** 置き場の状態。使用中と閉鎖。閉鎖した日から後の入出庫を受け付けない。 */
const STATUSES = ["active", "closed"] as const

/**
 * 倉庫や棚などの置き場の版。名前、任意の符号、状態を有効日とともに持つ。有効日は前の版より前にしない。閉鎖する版は、
 * その日の終わりにどの品目の在庫も0で、その日から後の入出庫が無いときだけ足せる。
 */
const schema = z.strictObject({
  id,
  expected_revision: revision,
  name: text(200),
  code: text(50).nullable(),
  status: z.enum(STATUSES),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})

export class InventoryLocationChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly code
  readonly status
  readonly effective_on
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.code = value.code
    this.status = value.status
    this.effective_on = value.effective_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: InventoryLocationChangeValue) {
    return sameJson(this, other)
  }
}
