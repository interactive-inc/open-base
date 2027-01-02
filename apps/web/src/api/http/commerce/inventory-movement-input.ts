import { z } from "zod"

const id = z.uuid().lowercase()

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

const trace = {
  lot_number: text(100).optional(),
  serial_number: text(100).optional(),
  expires_on: date.optional(),
}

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

const quantityLines = oneLinePerItem(z.strictObject({ ...trace, item_id: id, quantity, unit }), 1)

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
          ...trace,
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
      lines: oneLinePerItem(
        z.strictObject({
          ...trace,
          item_id: id,
          quantity,
          unit,
          order_line: z.number().int().positive().optional(),
        }),
        1,
      ),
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
          ...trace,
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
      movement.kind !== "issue" ||
      !!movement.order_id ||
      movement.lines.every((line) => line.order_line === undefined),
    "order_line requires order_id",
  )
  .refine(
    (movement) =>
      movement.kind !== "transfer" || movement.from_location_id !== movement.to_location_id,
    "a transfer moves between two locations",
  )
