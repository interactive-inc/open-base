import { sameJson } from "@open-base/core/lib/utils"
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

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)

/** 一行の数量の上限。最小の単位の整数で持ち、合計してもJSONの整数として誤差なく扱える範囲に収める。 */
const MAX_QUANTITY = 1_000_000_000_000

/** 一つの記録に並べる行の数の上限。 */
const MAX_LINES = 1000

/** 一つの品目に一行だけの行の並び。 */
const oneLinePerItem = <T extends z.ZodType<{ item_id: string }>>(line: T, min: number) =>
  z
    .array(line)
    .min(min)
    .max(MAX_LINES)
    .refine(
      (lines) => new Set(lines.map((item) => item.item_id)).size === lines.length,
      "one line per item",
    )

/**
 * 数量の単位。品目ごとに最小の単位を一つ決め、数量はその単位の整数で持つ。`piece`、`gram`、`millilitre` のように
 * 小文字の英字で書き、品目の最初の版から変えない。
 */
const unit = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u, "unit")

/** 棚卸の状態。数えている途中と確定。確定した棚卸には確定の版だけを足し、数えている途中には戻さない。 */
const STATUSES = ["counting", "fixed"] as const

/** 棚卸の一行。数えた数量は0以上の整数。 */
const lineSchema = z.strictObject({
  item_id: id,
  counted_quantity: z.number().int().min(0).max(MAX_QUANTITY),
  unit,
})

/**
 * 置き場と日ごとの棚卸の版。数えた数量はその日の終わりの数を表す。置き場と日は最初の版から変えない。確定すると、
 * 帳簿の数との差を棚卸の差異の調整として同じバッチで足し、`adjustment_id` をその調整の識別子にする。確定の後の訂正は
 * 確定の版を足し、そのときの帳簿の数との差を新しい調整として足す。
 */
const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    location_id: id,
    counted_on: date,
    status: z.enum(STATUSES),
    lines: oneLinePerItem(lineSchema, 0),
    adjustment_id: id.nullable(),
    reason: text(1000),
  })
  .refine(
    (value) => (value.status === "fixed") === (value.adjustment_id !== null),
    "a fixed stocktake names its adjustment and a counting one does not",
  )
  .refine(
    (value) => value.status === "counting" || value.lines.length > 0,
    "a fixed stocktake counts at least one item",
  )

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
    const value = schema.parse(props)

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

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: InventoryStocktakeChangeValue) {
    return sameJson(this, other)
  }
}
