import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)

/** 一行の数量の上限。最小の単位の整数で持ち、合計してもJSONの整数として誤差なく扱える範囲に収める。 */
export const MAX_QUANTITY = 1_000_000_000_000

/** 単価の上限（円）。数量と掛けた金額は整数の誤差なく扱える範囲を超えうるので、評価はBigIntで計算する。 */
export const MAX_UNIT_COST_YEN = 1_000_000_000_000

/** 一つの記録に並べる行の数の上限。 */
export const MAX_LINES = 1000

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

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
export const inventoryUnitSchema = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u, "unit")

/** 置き場の状態。使用中と閉鎖。閉鎖した日から後の入出庫を受け付けない。 */
export const INVENTORY_LOCATION_STATUSES = ["active", "closed"] as const

/**
 * 倉庫や棚などの置き場の版。名前、任意の符号、状態を有効日とともに持つ。有効日は前の版より前にしない。閉鎖する版は、
 * その日の終わりにどの品目の在庫も0で、その日から後の入出庫が無いときだけ足せる。
 */
export const inventoryLocationCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  name: text(200),
  code: text(50).nullable(),
  status: z.enum(INVENTORY_LOCATION_STATUSES),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})
export type InventoryLocationCommand = z.infer<typeof inventoryLocationCommandSchema>

/** 品目の状態。取扱中と取扱終了。取扱終了の日から後の入庫を受け付けず、残った在庫の出庫と調整は受け付ける。 */
export const INVENTORY_ITEM_STATUSES = ["active", "discontinued"] as const

/**
 * 在庫の数が負になる入出庫の扱い。既定は拒む（`reject`）。`allow` は、出庫を先に記録して入庫を後から記録する運用の
 * 品目だけに、版で明示して選ぶ。
 */
export const INVENTORY_NEGATIVE_POLICIES = ["reject", "allow"] as const

/**
 * 評価の方法。法人税法施行令28条1項1号の総平均法（`total_average`）と移動平均法（`moving_average`）だけを計算する。
 * どの方法を選び届け出るかは導入先が決め、品目の版に有効日とともに記録する。null は評価を計算しない。
 */
export const INVENTORY_VALUATION_METHODS = ["moving_average", "total_average"] as const
export type InventoryValuationMethod = (typeof INVENTORY_VALUATION_METHODS)[number]

/**
 * 在庫の品目の版。商品・サービスの識別子と版を指すだけで、商品の内容は読まない。指す商品が記録されていて、その版が
 * 実在するかは合成側が商品の公開操作で確かめる。商品の識別子と単位は最初の版から変えず、有効日は前の版より前にしない。
 */
export const inventoryItemCommandSchema = z.strictObject({
  id,
  expected_revision: revision,
  /** 指す商品・サービスの識別子と、この版を決めたときに確かめた商品の版。 */
  offering: z.strictObject({ id, revision: z.number().int().min(1).max(2147483647) }),
  /** 品目の名前。色や大きさなど、同じ商品の中で区別する名前を含めてよい。 */
  name: text(200),
  code: text(100).nullable(),
  unit: inventoryUnitSchema,
  negative_on_hand: z.enum(INVENTORY_NEGATIVE_POLICIES).default("reject"),
  valuation_method: z.enum(INVENTORY_VALUATION_METHODS).nullable(),
  status: z.enum(INVENTORY_ITEM_STATUSES),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})
export type InventoryItemCommand = z.infer<typeof inventoryItemCommandSchema>
export type InventoryItemInput = z.input<typeof inventoryItemCommandSchema>

/** 根拠の書類。Systemの添付の識別子と内容のハッシュか、伝票などの書類の名前と所在の説明。 */
export const inventoryEvidenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("attachment"),
    attachment_id: id,
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  }),
  z.strictObject({ type: z.literal("document"), description: text(500) }),
])

const quantity = z.number().int().min(1).max(MAX_QUANTITY)

const movementBase = {
  id,
  expected_revision: z.literal(0),
  effective_on: date,
  reason: text(1000),
  evidence: distinct(inventoryEvidenceSchema, 0, 20),
}

/** 入庫の一行。単価は受け取ったとおりに円の整数で持ち、分からなければ null。 */
export const inventoryReceiptLineSchema = z.strictObject({
  item_id: id,
  quantity,
  unit: inventoryUnitSchema,
  unit_cost_yen: z.number().int().min(0).max(MAX_UNIT_COST_YEN).nullable(),
})

/** 出庫と移動の一行。 */
export const inventoryQuantityLineSchema = z.strictObject({
  item_id: id,
  quantity,
  unit: inventoryUnitSchema,
})

/** 調整の一行。増やすときは正、減らすときは負の0でない整数。 */
export const inventoryAdjustmentLineSchema = z.strictObject({
  item_id: id,
  quantity: z
    .number()
    .int()
    .min(-MAX_QUANTITY)
    .max(MAX_QUANTITY)
    .refine((value) => value !== 0, "zero"),
  unit: inventoryUnitSchema,
})

/**
 * 調整の理由の区分。棚卸の差異（`count_difference`）、破損（`damage`）、紛失（`loss`）、発見（`found`）、その他。
 * 棚卸の差異は棚卸を確定するときだけ作り、棚卸の識別子と版を持つ。
 */
export const INVENTORY_ADJUSTMENT_CAUSES = [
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
export const inventoryMovementCommandSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...movementBase,
      kind: z.literal("receipt"),
      location_id: id,
      purchase_id: id.nullable(),
      lines: oneLinePerItem(inventoryReceiptLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("issue"),
      location_id: id,
      order_id: id.nullable(),
      lines: oneLinePerItem(inventoryQuantityLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("transfer"),
      from_location_id: id,
      to_location_id: id,
      lines: oneLinePerItem(inventoryQuantityLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("adjustment"),
      location_id: id,
      cause: z.enum(INVENTORY_ADJUSTMENT_CAUSES),
      /** 棚卸の差異で作った調整が指す、棚卸の識別子と確定した版。 */
      stocktake: z.strictObject({ id, revision: z.number().int().min(1) }).nullable(),
      lines: oneLinePerItem(inventoryAdjustmentLineSchema, 1),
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
export type InventoryMovementCommand = z.infer<typeof inventoryMovementCommandSchema>
export type InventoryMovementKind = InventoryMovementCommand["kind"]

/** 棚卸の状態。数えている途中と確定。確定した棚卸には確定の版だけを足し、数えている途中には戻さない。 */
export const INVENTORY_STOCKTAKE_STATUSES = ["counting", "fixed"] as const

/** 棚卸の一行。数えた数量は0以上の整数。 */
export const inventoryStocktakeLineSchema = z.strictObject({
  item_id: id,
  counted_quantity: z.number().int().min(0).max(MAX_QUANTITY),
  unit: inventoryUnitSchema,
})

/**
 * 置き場と日ごとの棚卸の版。数えた数量はその日の終わりの数を表す。置き場と日は最初の版から変えない。確定すると、
 * 帳簿の数との差を棚卸の差異の調整として同じバッチで足し、`adjustment_id` をその調整の識別子にする。確定の後の訂正は
 * 確定の版を足し、そのときの帳簿の数との差を新しい調整として足す。
 */
export const inventoryStocktakeCommandSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    location_id: id,
    counted_on: date,
    status: z.enum(INVENTORY_STOCKTAKE_STATUSES),
    lines: oneLinePerItem(inventoryStocktakeLineSchema, 0),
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
export type InventoryStocktakeCommand = z.infer<typeof inventoryStocktakeCommandSchema>
