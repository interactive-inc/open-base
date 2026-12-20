import { sql } from "drizzle-orm"
import { inventoryMovements as movements } from "@open-base/core/database/schema/commerce/inventory/inventory"
import {
  inventoryMovementCommandSchema,
  type InventoryMovementCommand,
  type InventoryMovementKind,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import type { InventoryMovementEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-movement.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: movements, target: "inventory_movement" }
const parse = (row: { snapshot_json: string }) =>
  inventoryMovementCommandSchema.parse(JSON.parse(row.snapshot_json))

export class InventoryMovementRepository {
  constructor(private readonly c: CatalogStorageContext) {}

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
    const { item_id, location_id, kind, ...page } = query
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
    return readCatalogRevisions<InventoryMovementCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      { ...page, history: false },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, movements, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(movement: InventoryMovementEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: movement.snapshot, key, references })
  }

  /**
   * 入出庫を足す文と監査の文を、実行せずに返す。棚卸の確定が、差異の調整を棚卸の版と同じバッチに並べるために使う。
   * 冪等キーは棚卸の版と同じ値を使い、入出庫の表の中で一意になる。
   */
  prepare(movement: InventoryMovementEntity, key: string): D1PreparedStatement[] {
    const { db, accountId, requestId, now } = this.c
    const command = movement.snapshot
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
      accountId,
      requestId,
      key,
      now.toISOString(),
      JSON.stringify(command),
    ]
    return [
      toD1Statement(
        db,
        sql`INSERT INTO ${movements} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
          values.map((value) => sql`${value}`),
          sql`, `,
        )})`,
      ),
      ...this.c.audit(storage.target, command.id, 1),
    ]
  }
}
