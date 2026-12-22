import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { targetSnapshotRevisions as snapshots } from "@open-base/core/database/schema/commerce/target/targets"
import {
  targetSnapshotRecordSchema,
  type TargetSnapshotEntity,
  type TargetSnapshotRecord,
} from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import {
  managedTargetSql,
  visibleTargetSql,
} from "@open-base/core/commerce/target/infrastructure/repositories/lib/target-scope-sql"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: snapshots, target: "target_snapshot" }
const parse = (row: { snapshot_json: string }) =>
  targetSnapshotRecordSchema.parse(JSON.parse(row.snapshot_json))

export type TargetSnapshotQuery = CatalogQuery & Readonly<{ target_id?: string }>

/** 見通しと比べる写しの上限。新しい順に読む。 */
export const MAX_COMPARED_SNAPSHOTS = 20

export class TargetSnapshotRepository {
  static revisionOf(entity: TargetSnapshotEntity) {
    return {
      id: entity.id,
      target_id: entity.targetId,
      target_revision: entity.targetRevision,
      expected_revision: entity.expectedRevision,
      taken_by: entity.takenBy,
      outlook: entity.outlook,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

  /** 読む人が閲覧の範囲に入る目標の写しだけを返す。範囲は目標の最新の版で決める。 */
  list(query: TargetSnapshotQuery, employeeId: string) {
    const conditions = [
      visibleTargetSql(sql`json_extract(current.snapshot_json, '$.target_id')`, employeeId),
    ]
    if (query.target_id !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.target_id') = ${query.target_id}`)
    return this.c.var.revisions.read<TargetSnapshotRecord>(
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
    const replay = (
      await this.c.var.revisions.load(snapshots, {
        id,
        key,
        compare: "first",
      })
    ).replay
    return replay ? parse(replay) : null
  }

  /** 目標の写しを新しい順に上限まで読む。 */
  async forTarget(targetId: string): Promise<readonly TargetSnapshotRecord[]> {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${snapshots}
          WHERE json_extract(snapshot_json, '$.target_id') = ${targetId}
          ORDER BY recorded_at DESC, record_id LIMIT ${MAX_COMPARED_SNAPSHOTS}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results ?? []).map(parse)
  }

  save(snapshot: TargetSnapshotEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: TargetSnapshotRepository.revisionOf(snapshot),
      key,
      references,
    })
  }

  /**
   * 見込みの写しを消し、消したことを同じバッチで監査に残す。写した目標の最新の版の登録した人か今の責任者だけが消せ、他の
   * 人の写しは無いものとして扱う。
   */
  delete(command: RevisionToDelete, employeeId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: managedTargetSql(
        sql`json_extract(${snapshots.snapshotJson}, '$.target_id')`,
        employeeId,
      ),
    })
  }

  /** 目標を消すときに、その目標の写しを全て消す文。目標の削除と同じバッチに並べる。 */
  prepareDeleteForTarget(targetId: string) {
    return toD1Statement(
      this.c.env.DB,
      sql`DELETE FROM ${snapshots} WHERE json_extract(${snapshots.snapshotJson}, '$.target_id') = ${targetId}`,
    )
  }
}
