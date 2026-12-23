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
const quantity = z.number().int().min(1).max(MAX_QUANTITY)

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

/** 在庫の品目の一つの版。 */
export const inventoryItemInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  /** 指す商品と、その版。 */
  offering: z.strictObject({ id, revision: z.number().int().min(1).max(2147483647) }),
  name: text(200),
  code: text(100).nullable(),
  unit,
  /** 在庫の数が負になる入出庫の扱い。省けば拒む。 */
  negative_on_hand: z.enum(["reject", "allow"]).default("reject"),
  /** 評価の方法。移動平均法か総平均法。null なら評価しない。 */
  valuation_method: z.enum(["moving_average", "total_average"]).nullable(),
  status: z.enum(["active", "discontinued"]),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})

/** 倉庫や棚などの置き場の一つの版。 */
export const inventoryLocationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  name: text(200),
  code: text(50).nullable(),
  status: z.enum(["active", "closed"]),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})

const movementBase = {
  id,
  expected_revision: z.literal(0),
  effective_on: date,
  reason: text(1000),
  /** 根拠の書類。添付の識別子と内容のハッシュか、伝票などの名前と所在の説明。 */
  evidence: z
    .array(
      z.discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("attachment"),
          attachment_id: id,
          sha256: z.string().regex(/^[0-9a-f]{64}$/u),
        }),
        z.strictObject({ type: z.literal("document"), description: text(500) }),
      ]),
    )
    .max(20)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    ),
}
const quantityLines = oneLinePerItem(z.strictObject({ item_id: id, quantity, unit }), 1)

/** 入出庫の記録。追記だけで、誤りは逆向きの記録で直す。棚卸の差異は棚卸の確定だけが作るので受け取らない。 */
export const inventoryMovementInputSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...movementBase,
      kind: z.literal("receipt"),
      location_id: id,
      purchase_id: id.nullable(),
      lines: oneLinePerItem(
        z.strictObject({
          item_id: id,
          quantity,
          unit,
          /** 円の整数の単価。分からなければ null。 */
          unit_cost_yen: z.number().int().min(0).max(1_000_000_000_000).nullable(),
        }),
        1,
      ),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("issue"),
      location_id: id,
      order_id: id.nullable(),
      lines: quantityLines,
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("transfer"),
      from_location_id: id,
      to_location_id: id,
      lines: quantityLines,
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("adjustment"),
      location_id: id,
      cause: z.enum(["damage", "loss", "found", "other"]),
      stocktake: z.null(),
      /** 増やすときは正、減らすときは負の数量。 */
      lines: oneLinePerItem(
        z.strictObject({
          item_id: id,
          quantity: z
            .number()
            .int()
            .min(-MAX_QUANTITY)
            .max(MAX_QUANTITY)
            .refine((value) => value !== 0, "zero"),
          unit,
        }),
        1,
      ),
    }),
  ])
  .refine(
    (movement) =>
      movement.kind !== "transfer" || movement.from_location_id !== movement.to_location_id,
    "a transfer moves between two locations",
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
