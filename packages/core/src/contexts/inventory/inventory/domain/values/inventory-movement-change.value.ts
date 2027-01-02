import { InventoryEntryValue } from "@open-base/core/inventory/inventory/domain/values/inventory-entry.value"
import { hasUniqueKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<
  {
    id: string
    expected_revision: 0
    effective_on: string
    reason: string
    evidence: (
      | { type: "attachment"; attachment_id: string; sha256: string }
      | { type: "document"; description: string }
    )[]
  } & (
    | {
        kind: "receipt"
        location_id: string
        purchase_id: string | null
        lines: {
          item_id: string
          quantity: number
          unit: string
          lot_number?: string
          serial_number?: string
          expires_on?: string
          unit_cost_yen: number | null
        }[]
      }
    | {
        kind: "issue"
        location_id: string
        order_id: string | null
        lines: {
          order_line?: number
          item_id: string
          quantity: number
          unit: string
          lot_number?: string
          serial_number?: string
          expires_on?: string
        }[]
      }
    | {
        kind: "transfer"
        from_location_id: string
        to_location_id: string
        lines: {
          item_id: string
          quantity: number
          unit: string
          lot_number?: string
          serial_number?: string
          expires_on?: string
        }[]
      }
    | {
        kind: "adjustment"
        location_id: string
        cause: "other" | "count_difference" | "damage" | "loss" | "found"
        stocktake: { id: string; revision: number } | null
        lines: {
          item_id: string
          quantity: number
          unit: string
          lot_number?: string
          serial_number?: string
          expires_on?: string
        }[]
      }
  )
>

const id = z.uuid().lowercase()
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
    .refine((lines) => hasUniqueKeys(lines, (item) => item.item_id), "one line per item")

/**
 * 数量の単位。品目ごとに最小の単位を一つ決め、数量はその単位の整数で持つ。`piece`、`gram`、`millilitre` のように
 * 小文字の英字で書き、品目の最初の版から変えない。
 */
const unit = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u, "unit")

/** 単価の上限（円）。数量と掛けた金額は整数の誤差なく扱える範囲を超えうるので、評価はBigIntで計算する。 */
const MAX_UNIT_COST_YEN = 1_000_000_000_000

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/** 根拠の書類。Systemの添付の識別子と内容のハッシュか、伝票などの書類の名前と所在の説明。 */
const evidenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("attachment"),
    attachment_id: id,
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  }),
  z.strictObject({ type: z.literal("document"), description: text(500) }),
])

const quantity = z.number().int().min(1).max(MAX_QUANTITY)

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
  evidence: distinct(evidenceSchema, 0, 20),
}

/** 入庫の一行。単価は受け取ったとおりに円の整数で持ち、分からなければ null。 */
const receiptLineSchema = z.strictObject({
  ...trace,
  item_id: id,
  quantity,
  unit,
  unit_cost_yen: z.number().int().min(0).max(MAX_UNIT_COST_YEN).nullable(),
})

/** 出庫と移動の一行。 */
const quantityLineSchema = z.strictObject({
  ...trace,
  item_id: id,
  quantity,
  unit,
})

/** 調整の一行。増やすときは正、減らすときは負の0でない整数。 */
const adjustmentLineSchema = z.strictObject({
  ...trace,
  item_id: id,
  quantity: z
    .number()
    .int()
    .min(-MAX_QUANTITY)
    .max(MAX_QUANTITY)
    .refine((value) => value !== 0, "zero"),
  unit,
})

/**
 * 調整の理由の区分。棚卸の差異（`count_difference`）、破損（`damage`）、紛失（`loss`）、発見（`found`）、その他。
 * 棚卸の差異は棚卸を確定するときだけ作り、棚卸の識別子と版を持つ。
 */
const ADJUSTMENT_CAUSES = ["count_difference", "damage", "loss", "found", "other"] as const

/**
 * 入出庫の記録。追記だけで版を足さず、誤りは逆向きの記録を足して直す。入庫は購買の識別子、出庫は受注の識別子を任意で
 * 指す。指す購買と受注が記録されているかは合成側が各所有者の公開操作で確かめる。
 */
const schema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...movementBase,
      kind: z.literal("receipt"),
      location_id: id,
      purchase_id: id.nullable(),
      lines: oneLinePerItem(receiptLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("issue"),
      location_id: id,
      order_id: id.nullable(),
      lines: oneLinePerItem(
        quantityLineSchema.extend({ order_line: z.number().int().positive().optional() }),
        1,
      ),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("transfer"),
      from_location_id: id,
      to_location_id: id,
      lines: oneLinePerItem(quantityLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("adjustment"),
      location_id: id,
      cause: z.enum(ADJUSTMENT_CAUSES),
      /** 棚卸の差異で作った調整が指す、棚卸の識別子と確定した版。 */
      stocktake: z.strictObject({ id, revision: z.number().int().min(1) }).nullable(),
      lines: oneLinePerItem(adjustmentLineSchema, 1),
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
  .refine(
    (movement) =>
      movement.kind !== "adjustment" ||
      (movement.cause === "count_difference") === (movement.stocktake !== null),
    "a count difference points at its stocktake and other causes do not",
  )

export class InventoryMovementChangeValue {
  readonly id
  readonly expected_revision
  readonly effective_on
  readonly reason
  readonly evidence
  readonly movement

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.effective_on = value.effective_on
    this.reason = value.reason
    this.evidence = value.evidence
    this.movement = Object.freeze(value)
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: InventoryMovementChangeValue) {
    return sameJson(this, other)
  }

  /**
   * 品目と置き場ごとの増減に分ける。移動は出す置き場の減と入れる置き場の増の二件になる。データベースでは
   * `inventory_entries` に、入出庫を足したtriggerが同じ形で書く。
   */
  entriesAt(recordedAt: string) {
    const movement = this.movement

    const base = {
      movement_id: this.id,
      effective_on: this.effective_on,
      recorded_at: recordedAt,
      unit_cost_yen: null,
      stocktake_id: null,
    }

    switch (movement.kind) {
      case "receipt":
        return movement.lines.map(
          (line, index) =>
            new InventoryEntryValue({
              ...base,
              ...line,
              kind: movement.kind,
              line_index: index,
              location_id: movement.location_id,
            }),
        )
      case "issue":
        return movement.lines.map(
          (line, index) =>
            new InventoryEntryValue({
              ...base,
              ...line,
              kind: movement.kind,
              line_index: index,
              location_id: movement.location_id,
              quantity: -line.quantity,
            }),
        )
      case "transfer":
        return movement.lines.flatMap((line, index) => [
          new InventoryEntryValue({
            ...base,
            ...line,
            kind: movement.kind,
            line_index: index,
            location_id: movement.from_location_id,
            quantity: -line.quantity,
          }),
          new InventoryEntryValue({
            ...base,
            ...line,
            kind: movement.kind,
            line_index: index,
            location_id: movement.to_location_id,
          }),
        ])
      case "adjustment":
        return movement.lines.map(
          (line, index) =>
            new InventoryEntryValue({
              ...base,
              ...line,
              kind: movement.kind,
              line_index: index,
              location_id: movement.location_id,
              stocktake_id: movement.stocktake?.id ?? null,
            }),
        )
    }
  }
}
