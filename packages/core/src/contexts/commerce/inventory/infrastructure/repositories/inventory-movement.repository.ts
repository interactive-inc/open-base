import {
  InventoryMovementChangeValue,
  type InventoryMovementCommand,
  type InventoryMovementKind,
} from "@open-base/core/commerce/inventory/domain/values/inventory-movement-change.value"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryMovements as movements } from "@open-base/core/database/schema/commerce/inventory/inventory"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: movements, target: "inventory_movement" }
const parse = (row: { snapshot_json: string }) =>
  InventoryMovementChangeValue.schema.parse(JSON.parse(row.snapshot_json))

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
      kind?: InventoryMovementKind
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

    return this.c.var.revisions.read<InventoryMovementCommand>(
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
