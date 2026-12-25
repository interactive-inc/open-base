import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  status: "active" | "inactive"
  reason?: string | undefined
}>

const schema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 価格表の名前。一覧と帳票に一行で出すので、200字まで。 */
  name: z.string().trim().min(1).max(200),
  /** `inactive` は、新しい見積に使えない価格表。 */
  status: z.enum(["active", "inactive"]),
  /** 理由。省ける。版の履歴に並べて読むため、1000字までにする。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})

/** 価格表の一つの版。金額は持たず、商品・サービスの料金が価格表を指して持つ。 */
export class PriceListChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: PriceListChangeValue) {
    return sameJson(this, other)
  }
}
