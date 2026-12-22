import { z } from "zod"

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
const unitSchema = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u, "unit")
export const inventoryFieldsRules = Object.freeze({
  id,
  revision,
  date,
  text,
  MAX_QUANTITY,
  MAX_LINES,
  oneLinePerItem,
  unitSchema,
})
