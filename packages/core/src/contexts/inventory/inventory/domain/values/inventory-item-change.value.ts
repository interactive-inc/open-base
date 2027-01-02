import { sameJson } from "@open-base/core/lib/utils"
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

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)

/**
 * 数量の単位。品目ごとに最小の単位を一つ決め、数量はその単位の整数で持つ。`piece`、`gram`、`millilitre` のように
 * 小文字の英字で書き、品目の最初の版から変えない。
 */
const unit = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u, "unit")

/** 品目の状態。取扱中と取扱終了。取扱終了の日から後の入庫を受け付けず、残った在庫の出庫と調整は受け付ける。 */
const STATUSES = ["active", "discontinued"] as const

/**
 * 在庫の数が負になる入出庫の扱い。既定は拒む（`reject`）。`allow` は、出庫を先に記録して入庫を後から記録する運用の
 * 品目だけに、版で明示して選ぶ。
 */
const NEGATIVE_POLICIES = ["reject", "allow"] as const

/**
 * 在庫の品目の版。商品・サービスの識別子と版を指すだけで、商品の内容は読まない。指す商品が記録されていて、その版が
 * 実在するかは合成側が商品の公開操作で確かめる。商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。
 */
const schema = z.strictObject({
  id,
  expected_revision: revision,
  /** 指す商品・サービスの識別子と、この版を決めたときに確かめた商品の版。 */
  offering: z.strictObject({
    id,
    revision: z.number().int().min(1).max(2147483647),
  }),
  /** 品目の名前。色や大きさなど、同じ商品の中で区別する名前を含めてよい。 */
  name: text(200),
  code: text(100).nullable(),
  unit,
  negative_on_hand: z.enum(NEGATIVE_POLICIES).default("reject"),
  valuation_method: z.enum(["moving_average", "total_average"]).nullable(),
  status: z.enum(STATUSES),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})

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
    const value = schema.parse(props)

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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: InventoryItemChangeValue) {
    return sameJson(this, other)
  }
}
