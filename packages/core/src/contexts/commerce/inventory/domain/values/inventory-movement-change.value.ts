import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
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
        lines: { item_id: string; quantity: number; unit: string; unit_cost_yen: number | null }[]
      }
    | {
        kind: "issue"
        location_id: string
        order_id: string | null
        lines: { item_id: string; quantity: number; unit: string }[]
      }
    | {
        kind: "transfer"
        from_location_id: string
        to_location_id: string
        lines: { item_id: string; quantity: number; unit: string }[]
      }
    | {
        kind: "adjustment"
        location_id: string
        cause: "other" | "count_difference" | "damage" | "loss" | "found"
        stocktake: { id: string; revision: number } | null
        lines: { item_id: string; quantity: number; unit: string }[]
      }
  )
>
export type InventoryMovementCommand = Props
export type InventoryMovementKind = InventoryMovementCommand["kind"]

export class InventoryMovementChangeValue {
  readonly id
  readonly expected_revision
  readonly effective_on
  readonly reason
  readonly evidence
  readonly movement

  constructor(props: Props) {
    const value = InventoryMovementChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.effective_on = value.effective_on
    this.reason = value.reason
    this.evidence = value.evidence
    this.movement = Object.freeze(value)
    Object.freeze(this)
  }

  /** 単価の上限（円）。数量と掛けた金額は整数の誤差なく扱える範囲を超えうるので、評価はBigIntで計算する。 */
  static readonly MAX_UNIT_COST_YEN = 1_000_000_000_000

  /** 重なりの無い一覧。 */
  private static readonly distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
    z
      .array(item)
      .min(min)
      .max(max)
      .refine(
        (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
        "duplicate",
      )

  /** 根拠の書類。Systemの添付の識別子と内容のハッシュか、伝票などの書類の名前と所在の説明。 */
  static readonly evidenceSchema = z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: inventoryFieldsRules.id,
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("document"), description: inventoryFieldsRules.text(500) }),
  ])

  private static readonly quantity = z.number().int().min(1).max(inventoryFieldsRules.MAX_QUANTITY)

  private static readonly movementBase = {
    id: inventoryFieldsRules.id,
    expected_revision: z.literal(0),
    effective_on: inventoryFieldsRules.date,
    reason: inventoryFieldsRules.text(1000),
    evidence: InventoryMovementChangeValue.distinct(
      InventoryMovementChangeValue.evidenceSchema,
      0,
      20,
    ),
  }

  /** 入庫の一行。単価は受け取ったとおりに円の整数で持ち、分からなければ null。 */
  static readonly receiptLineSchema = z.strictObject({
    item_id: inventoryFieldsRules.id,
    quantity: InventoryMovementChangeValue.quantity,
    unit: inventoryFieldsRules.unitSchema,
    unit_cost_yen: z
      .number()
      .int()
      .min(0)
      .max(InventoryMovementChangeValue.MAX_UNIT_COST_YEN)
      .nullable(),
  })

  /** 出庫と移動の一行。 */
  static readonly quantityLineSchema = z.strictObject({
    item_id: inventoryFieldsRules.id,
    quantity: InventoryMovementChangeValue.quantity,
    unit: inventoryFieldsRules.unitSchema,
  })

  /** 調整の一行。増やすときは正、減らすときは負の0でない整数。 */
  static readonly adjustmentLineSchema = z.strictObject({
    item_id: inventoryFieldsRules.id,
    quantity: z
      .number()
      .int()
      .min(-inventoryFieldsRules.MAX_QUANTITY)
      .max(inventoryFieldsRules.MAX_QUANTITY)
      .refine((value) => value !== 0, "zero"),
    unit: inventoryFieldsRules.unitSchema,
  })

  /**
   * 調整の理由の区分。棚卸の差異（`count_difference`）、破損（`damage`）、紛失（`loss`）、発見（`found`）、その他。
   * 棚卸の差異は棚卸を確定するときだけ作り、棚卸の識別子と版を持つ。
   */
  static readonly ADJUSTMENT_CAUSES = [
    "count_difference",
    "damage",
    "loss",
    "found",
    "other",
  ] as const

  /**
   * 入出庫の記録。追記だけで版を足さず、誤りは逆向きの記録を足して直す。入庫は購買の識別子、出庫は受注の識別子を任意で
   * 指す。指す購買と受注が記録されているかは合成側が各所有者の公開操作で確かめる。
   */
  static readonly schema = z
    .discriminatedUnion("kind", [
      z.strictObject({
        ...InventoryMovementChangeValue.movementBase,
        kind: z.literal("receipt"),
        location_id: inventoryFieldsRules.id,
        purchase_id: inventoryFieldsRules.id.nullable(),
        lines: inventoryFieldsRules.oneLinePerItem(
          InventoryMovementChangeValue.receiptLineSchema,
          1,
        ),
      }),
      z.strictObject({
        ...InventoryMovementChangeValue.movementBase,
        kind: z.literal("issue"),
        location_id: inventoryFieldsRules.id,
        order_id: inventoryFieldsRules.id.nullable(),
        lines: inventoryFieldsRules.oneLinePerItem(
          InventoryMovementChangeValue.quantityLineSchema,
          1,
        ),
      }),
      z.strictObject({
        ...InventoryMovementChangeValue.movementBase,
        kind: z.literal("transfer"),
        from_location_id: inventoryFieldsRules.id,
        to_location_id: inventoryFieldsRules.id,
        lines: inventoryFieldsRules.oneLinePerItem(
          InventoryMovementChangeValue.quantityLineSchema,
          1,
        ),
      }),
      z.strictObject({
        ...InventoryMovementChangeValue.movementBase,
        kind: z.literal("adjustment"),
        location_id: inventoryFieldsRules.id,
        cause: z.enum(InventoryMovementChangeValue.ADJUSTMENT_CAUSES),
        /** 棚卸の差異で作った調整が指す、棚卸の識別子と確定した版。 */
        stocktake: z
          .strictObject({ id: inventoryFieldsRules.id, revision: z.number().int().min(1) })
          .nullable(),
        lines: inventoryFieldsRules.oneLinePerItem(
          InventoryMovementChangeValue.adjustmentLineSchema,
          1,
        ),
      }),
    ])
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
}
