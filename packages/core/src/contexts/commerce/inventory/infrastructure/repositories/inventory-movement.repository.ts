import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryMovements as movements } from "@open-base/core/database/schema/commerce/inventory"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

/** 単価の上限（円）。数量と掛けた金額は整数の誤差なく扱える範囲を超えうるので、評価はBigIntで計算する。 */
const MAX_UNIT_COST_YEN = 1_000_000_000_000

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

/** 根拠の書類。Systemの添付の識別子と内容のハッシュか、伝票などの書類の名前と所在の説明。 */
const evidenceSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("attachment"),
    attachment_id: inventoryFieldsRules.id,
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  }),
  z.strictObject({ type: z.literal("document"), description: inventoryFieldsRules.text(500) }),
])

const quantity = z.number().int().min(1).max(inventoryFieldsRules.MAX_QUANTITY)

const movementBase = {
  id: inventoryFieldsRules.id,
  expected_revision: z.literal(0),
  effective_on: inventoryFieldsRules.date,
  reason: inventoryFieldsRules.text(1000),
  evidence: distinct(evidenceSchema, 0, 20),
}

/** 入庫の一行。単価は受け取ったとおりに円の整数で持ち、分からなければ null。 */
const receiptLineSchema = z.strictObject({
  item_id: inventoryFieldsRules.id,
  quantity: quantity,
  unit: inventoryFieldsRules.unitSchema,
  unit_cost_yen: z.number().int().min(0).max(MAX_UNIT_COST_YEN).nullable(),
})

/** 出庫と移動の一行。 */
const quantityLineSchema = z.strictObject({
  item_id: inventoryFieldsRules.id,
  quantity: quantity,
  unit: inventoryFieldsRules.unitSchema,
})

/** 調整の一行。増やすときは正、減らすときは負の0でない整数。 */
const adjustmentLineSchema = z.strictObject({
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
const ADJUSTMENT_CAUSES = ["count_difference", "damage", "loss", "found", "other"] as const

/** 保存した入出庫。 */
const snapshotSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...movementBase,
      kind: z.literal("receipt"),
      location_id: inventoryFieldsRules.id,
      purchase_id: inventoryFieldsRules.id.nullable(),
      lines: inventoryFieldsRules.oneLinePerItem(receiptLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("issue"),
      location_id: inventoryFieldsRules.id,
      order_id: inventoryFieldsRules.id.nullable(),
      lines: inventoryFieldsRules.oneLinePerItem(quantityLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("transfer"),
      from_location_id: inventoryFieldsRules.id,
      to_location_id: inventoryFieldsRules.id,
      lines: inventoryFieldsRules.oneLinePerItem(quantityLineSchema, 1),
    }),
    z.strictObject({
      ...movementBase,
      kind: z.literal("adjustment"),
      location_id: inventoryFieldsRules.id,
      cause: z.enum(ADJUSTMENT_CAUSES),
      /** 棚卸の差異で作った調整が指す、棚卸の識別子と確定した版。 */
      stocktake: z
        .strictObject({ id: inventoryFieldsRules.id, revision: z.number().int().min(1) })
        .nullable(),
      lines: inventoryFieldsRules.oneLinePerItem(adjustmentLineSchema, 1),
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

type MovementSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: movements, target: "inventory_movement" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

export class InventoryMovementRepository {
  static revisionOf(entity: InventoryMovementEntity) {
    return {
      ...(entity.movement.kind === "receipt"
        ? {
            kind: entity.movement.kind,
            location_id: entity.movement.locationId,
            purchase_id: entity.movement.purchaseId,
            lines: entity.movement.lines,
          }
        : entity.movement.kind === "issue"
          ? {
              kind: entity.movement.kind,
              location_id: entity.movement.locationId,
              order_id: entity.movement.orderId,
              lines: entity.movement.lines,
            }
          : entity.movement.kind === "transfer"
            ? {
                kind: entity.movement.kind,
                from_location_id: entity.movement.fromLocationId,
                to_location_id: entity.movement.toLocationId,
                lines: entity.movement.lines,
              }
            : {
                kind: entity.movement.kind,
                location_id: entity.movement.locationId,
                cause: entity.movement.cause,
                stocktake: entity.movement.stocktake,
                lines: entity.movement.lines,
              }),
      id: entity.id,
      expected_revision: entity.expectedRevision,
      effective_on: entity.effectiveOn,
      reason: entity.reason,
      evidence: entity.evidence,
    }
  }

  constructor(private readonly c: Context) {}

  /**
   * 入出庫を一覧する。品目、置き場、種類を指せば、その入出庫だけを返す。置き場は移動の出す側と入れる側のどちらにも
   * 当たる。読んだ識別子を監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      item_id?: string
      location_id?: string
      kind?: MovementSnapshot["kind"]
      offset: number
      limit: number
    }>,
  ) {
    const item_id = query.item_id
    const location_id = query.location_id
    const kind = query.kind
    const page = omitKeys(query, ["item_id", "location_id", "kind"])

    const filters = [
      ...(item_id === undefined
        ? []
        : [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line
              WHERE json_extract(line.value, '$.item_id') = ${item_id})`,
          ]),
      ...(location_id === undefined
        ? []
        : [
            sql`${location_id} IN (
              json_extract(current.snapshot_json, '$.location_id'),
              json_extract(current.snapshot_json, '$.from_location_id'),
              json_extract(current.snapshot_json, '$.to_location_id'))`,
          ]),
      ...(kind === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.kind') = ${kind}`]),
    ]

    return this.c.var.revisions.read<MovementSnapshot>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      { ...page, history: false },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(movements, {
      id,
      key,
      compare: "first",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 入出庫を足す。`entryCount` は確かめた時に読んだ、触れる品目と置き場の組の増減の数で、保存の時にも変わっていないことを同じバッチで確かめる。 */
  save(movement: InventoryMovementEntity, key: string, entryCount: number) {
    const pairs = movement.entries.map((entry) => ({
      item_id: entry.item_id,
      location_id: entry.location_id,
    }))

    return this.c.var.revisions.save(storage, {
      command: InventoryMovementRepository.revisionOf(movement),
      key,
      references: [new InventoryEntryAdapter(this.c).requireCount({ pairs }, entryCount)],
    })
  }

  /**
   * 入出庫を足す文と監査の文を、実行せずに返す。棚卸の確定が、差異の調整を棚卸の版と同じバッチに並べるために使う。
   * 冪等キーは棚卸の版と同じ値を使い、入出庫の表の中で一意になる。
   */
  prepare(movement: InventoryMovementEntity, key: string): D1PreparedStatement[] {
    const command = InventoryMovementRepository.revisionOf(movement)

    const columns = [
      movements.recordId,
      movements.revision,
      movements.actorAccountId,
      movements.requestId,
      movements.idempotencyKey,
      movements.recordedAt,
      movements.snapshotJson,
    ].map((column) => sql.identifier(column.name))

    const values = [
      command.id,
      1,
      this.c.var.revisions.access.accountId,
      this.c.var.revisions.access.requestId,
      key,
      this.c.var.revisions.access.now.toISOString(),
      JSON.stringify(command),
    ]

    return [
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${movements} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
          values.map((value) => sql`${value}`),
          sql`, `,
        )})`,
      ),
      ...this.c.var.revisions.access.audit(storage.target, command.id, 1),
    ]
  }
}
