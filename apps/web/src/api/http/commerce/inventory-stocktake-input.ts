import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 一行の数量の上限。最小の単位の整数で数える。 */
const MAX_QUANTITY = 1_000_000_000_000

/** 一つの記録に並べる行の数の上限。 */
const MAX_LINES = 1000

/** 数量の単位。品目ごとに一つ決め、小文字の英字で書く。 */
const unit = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u)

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

/** 置き場と日ごとの棚卸の一つの版。確定する版は、差の調整に付ける識別子を持つ。 */
export const inventoryStocktakeInputSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    location_id: id,
    counted_on: date,
    status: z.enum(["counting", "fixed"]),
    lines: oneLinePerItem(
      z.strictObject({
        item_id: id,
        counted_quantity: z.number().int().min(0).max(MAX_QUANTITY),
        unit,
      }),
      0,
    ),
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
