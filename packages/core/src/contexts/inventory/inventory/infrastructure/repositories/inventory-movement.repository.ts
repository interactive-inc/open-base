import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryMovements as movements } from "@open-base/core/database/schema/inventory/inventory"
import { InventoryMovementChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-movement-change.value"
import { InventoryMovementEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-movement.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

const trace = {
  lot_number: z.string().optional(),
  serial_number: z.string().optional(),
  expires_on: z.string().optional(),
}

const quantityLines = z.array(
  z.strictObject({ ...trace, item_id: z.string(), quantity: z.number(), unit: z.string() }),
)

const rowBase = {
  id: z.string(),
  expected_revision: z.literal(0),
  effective_on: z.string(),
  reason: z.string(),
  evidence: z.array(
    z.discriminatedUnion("type", [
      z.strictObject({
        type: z.literal("attachment"),
        attachment_id: z.string(),
        sha256: z.string(),
      }),
      z.strictObject({ type: z.literal("document"), description: z.string() }),
    ]),
  ),
}

/** 保存した入出庫。 */
const rowSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...rowBase,
    kind: z.literal("receipt"),
    location_id: z.string(),
    purchase_id: z.string().nullable(),
    lines: z.array(
      z.strictObject({
        ...trace,
        item_id: z.string(),
        quantity: z.number(),
        unit: z.string(),
        unit_cost_yen: z.number().nullable(),
      }),
    ),
  }),
  z.strictObject({
    ...rowBase,
    kind: z.literal("issue"),
    location_id: z.string(),
    order_id: z.string().nullable(),
    lines: z.array(
      z.strictObject({
        ...trace,
        item_id: z.string(),
        quantity: z.number(),
        unit: z.string(),
        order_line: z.number().int().positive().optional(),
      }),
    ),
  }),
  z.strictObject({
    ...rowBase,
    kind: z.literal("transfer"),
    from_location_id: z.string(),
    to_location_id: z.string(),
    lines: quantityLines,
  }),
  z.strictObject({
    ...rowBase,
    kind: z.literal("adjustment"),
    location_id: z.string(),
    cause: z.enum(["count_difference", "damage", "loss", "found", "other"]),
    stocktake: z.strictObject({ id: z.string(), revision: z.number() }).nullable(),
    lines: quantityLines,
  }),
])

const storage = { table: movements, target: "inventory_movement" }

export class InventoryMovementRepository {
  constructor(private readonly c: Context) {}

  /**
   * 入出庫を一覧する。品目、置き場、購買、種類を指せば、その入出庫だけを返す。置き場は移動の出す側と入れる側のどちらにも
   * 当たる。読んだ識別子を監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      item_id?: string
      lot_number?: string
      serial_number?: string
      location_id?: string
      purchase_id?: string
      kind?: InventoryMovementChangeValue["movement"]["kind"]
      offset: number
      limit: number
    }>,
  ) {
    const page = omitKeys(query, [
      "item_id",
      "lot_number",
      "serial_number",
      "location_id",
      "purchase_id",
      "kind",
    ])

    const lineFilters = [
      ...(query.item_id === undefined
        ? []
        : [sql`json_extract(line.value, '$.item_id') = ${query.item_id}`]),
      ...(query.lot_number === undefined
        ? []
        : [sql`json_extract(line.value, '$.lot_number') = ${query.lot_number}`]),
      ...(query.serial_number === undefined
        ? []
        : [sql`json_extract(line.value, '$.serial_number') = ${query.serial_number}`]),
    ]

    const filters = [
      ...(lineFilters.length
        ? [
            sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line WHERE ${sql.join(lineFilters, sql` AND `)})`,
          ]
        : []),
      ...(query.location_id === undefined
        ? []
        : [
            sql`${query.location_id} IN (
              json_extract(current.snapshot_json, '$.location_id'),
              json_extract(current.snapshot_json, '$.from_location_id'),
              json_extract(current.snapshot_json, '$.to_location_id'))`,
          ]),
      ...(query.purchase_id === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.purchase_id') = ${query.purchase_id}`]),
      ...(query.kind === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.kind') = ${query.kind}`]),
    ]

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 入出庫を足す。`entryCount` は確かめた時に読んだ、触れる品目と置き場の組の増減の数で、保存の時にも変わっていないことを同じバッチで確かめる。根拠の添付は、記録する本人のものとして確かめて同じバッチで紐付ける。 */
  async save(movement: InventoryMovementEntity, key: string, entryCount: number) {
    const links = await new SystemAttachmentLinks(this.c).prepare({
      attachments: movement.version.evidence.filter((item) => item.type === "attachment"),
    })

    if (links instanceof ApplicationError) {
      return links
    }

    const saved = await this.c.var.revisions.save(storage, {
      command: this.toRow(movement),
      key,
      references: [
        new InventoryEntryAdapter(this.c).requireCount({ pairs: movement.pairs }, entryCount),
        ...links,
      ],
    })

    if (
      saved instanceof ConflictError &&
      saved.cause instanceof Error &&
      saved.cause.message.includes("catalog_revision_conflict:inventory_order_line_unavailable")
    ) {
      return new ConflictError("inventory_order_line_unavailable", undefined, { cause: saved })
    }

    return saved
  }

  /**
   * 入出庫を足す文と監査の文を、実行せずに返す。棚卸の差異や出荷の出庫を、その版と同じバッチに並べる。
   * 冪等キーは元の版と同じ値を使い、入出庫の表の中で一意になる。どちらも根拠の添付は持たない。
   */
  prepare(movement: InventoryMovementEntity, key: string): D1PreparedStatement[] {
    const command = this.toRow(movement)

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
      ...this.c.var.revisions.access.audit({
        targetType: storage.target,
        targetId: command.id,
        revision: 1,
        action: `${storage.target}.record.saved`,
      }),
    ]
  }

  private toRow(movement: InventoryMovementEntity): z.infer<typeof rowSchema> {
    const shared = {
      id: movement.id,
      expected_revision: movement.version.expected_revision,
      effective_on: movement.version.effective_on,
      reason: movement.version.reason,
      evidence: movement.version.evidence,
    }

    const content = movement.version.movement

    switch (content.kind) {
      case "receipt":
        return {
          kind: content.kind,
          location_id: content.location_id,
          purchase_id: content.purchase_id,
          lines: content.lines,
          ...shared,
        }
      case "issue":
        return {
          kind: content.kind,
          location_id: content.location_id,
          order_id: content.order_id,
          lines: content.lines,
          ...shared,
        }
      case "transfer":
        return {
          kind: content.kind,
          from_location_id: content.from_location_id,
          to_location_id: content.to_location_id,
          lines: content.lines,
          ...shared,
        }
      case "adjustment":
        return {
          kind: content.kind,
          location_id: content.location_id,
          cause: content.cause,
          stocktake: content.stocktake,
          lines: content.lines,
          ...shared,
        }
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new InventoryMovementEntity({
      version: new InventoryMovementChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
