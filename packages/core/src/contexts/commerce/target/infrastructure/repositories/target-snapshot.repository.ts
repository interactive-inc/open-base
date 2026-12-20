import { sql } from "drizzle-orm"
import { targetSnapshotRevisions as snapshots } from "@open-base/core/database/schema/commerce/target/targets"
import {
  targetSnapshotRecordSchema,
  type TargetSnapshotEntity,
  type TargetSnapshotRecord,
} from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import { visibleTargetSql } from "@open-base/core/commerce/target/infrastructure/repositories/lib/target-scope-sql"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: snapshots, target: "target_snapshot" }
const parse = (row: { snapshot_json: string }) =>
  targetSnapshotRecordSchema.parse(JSON.parse(row.snapshot_json))

export type TargetSnapshotQuery = CatalogQuery & Readonly<{ target_id?: string }>

/** 見通しと比べる写しの上限。新しい順に読む。 */
export const MAX_COMPARED_SNAPSHOTS = 20

export class TargetSnapshotRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 読む人が閲覧の範囲に入る目標の写しだけを返す。範囲は目標の最新の版で決める。 */
  list(query: TargetSnapshotQuery, employeeId: string) {
    const conditions = [
      visibleTargetSql(sql`json_extract(current.snapshot_json, '$.target_id')`, employeeId),
    ]
    if (query.target_id !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.target_id') = ${query.target_id}`)
    return readCatalogRevisions<TargetSnapshotRecord>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した写し。写しは一度だけ記録するので、比べる版は無い。 */
  async replay(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, snapshots, {
      id,
      key,
      compare: "first",
    })
    return replay ? parse(replay) : null
  }

  /** 目標の写しを新しい順に上限まで読む。 */
  async forTarget(targetId: string): Promise<readonly TargetSnapshotRecord[]> {
    const { db, guards } = this.c
    const [result] = await db.batch<{ snapshot_json: string }>([
      toD1Statement(
        db,
        sql`SELECT snapshot_json FROM ${snapshots}
          WHERE json_extract(snapshot_json, '$.target_id') = ${targetId}
          ORDER BY recorded_at DESC, record_id LIMIT ${MAX_COMPARED_SNAPSHOTS}`,
      ),
      ...guards,
    ])
    return (result?.results ?? []).map(parse)
  }

  save(snapshot: TargetSnapshotEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: snapshot.record, key, references })
  }
}
