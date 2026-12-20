import { sql, type SQL } from "drizzle-orm"
import { targetRevisions as targets } from "@open-base/core/database/schema/commerce/target/targets"
import {
  targetRecordSchema,
  type TargetEntity,
  type TargetRecord,
} from "@open-base/core/commerce/target/domain/entities/target.entity"
import {
  manageableTargetSql,
  visibleTargetSql,
} from "@open-base/core/commerce/target/infrastructure/repositories/lib/target-scope-sql"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: targets, target: "target" }
const parse = (row: { snapshot_json: string }) =>
  targetRecordSchema.parse(JSON.parse(row.snapshot_json))

export type TargetQuery = CatalogQuery &
  Readonly<{
    scope?: "company" | "organization" | "employee"
    organization_id?: string
    employee_id?: string
    active_on?: string
  }>

/** 目標の最新の版。 */
export type TargetLatest = Readonly<{ revision: number; record: TargetRecord }>

export class TargetRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 読む人が閲覧の範囲に入る目標だけを返す。範囲は最新の版で決めるので、範囲から外れた人には過去の版も返さない。
   * `active_on` はその日を期間に含む目標に絞る。
   */
  list(query: TargetQuery, employeeId: string) {
    const conditions: SQL[] = [visibleTargetSql(sql`current.record_id`, employeeId)]
    if (query.scope !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.scope.kind') = ${query.scope}`)
    if (query.organization_id !== undefined)
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.scope.organization_id') = ${query.organization_id}`,
      )
    if (query.employee_id !== undefined)
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.scope.employee_id') = ${query.employee_id}`,
      )
    if (query.active_on !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
        AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`)
    return readCatalogRevisions<TargetRecord>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, targets, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { record: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 目標の最新の版。 */
  async latest(id: string): Promise<TargetLatest | null> {
    const { db, guards } = this.c
    const [result] = await db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        db,
        sql`SELECT revision, snapshot_json FROM ${targets} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
      ),
      ...guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, record: parse(row) } : null
  }

  /** 目標の最新の版が指定の版のまま有効で、記録する人が管理できることを、保存と同じバッチで確かめる文。 */
  requireManageable(id: string, revision: number, employeeId: string) {
    return batchGuard(this.c.db, manageableTargetSql(id, revision, employeeId))
  }

  save(target: TargetEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: target.record, key, references })
  }

  /**
   * 目標を全ての版ごと消し、消したことを同じバッチで監査に残す。最新の版の登録した人か今の責任者だけが消せ、他の人の
   * 目標は無いものとして扱う。`dependents` はこの目標にしか意味を持たない記録（見込みの写し）を消す文。
   */
  delete(
    command: CatalogDeletionCommand,
    employeeId: string,
    dependents: readonly D1PreparedStatement[],
  ) {
    return deleteCatalogRecord(this.c, storage, {
      ...command,
      owner: sql`(json_extract(${targets.snapshotJson}, '$.created_by') = ${employeeId}
        OR json_extract(${targets.snapshotJson}, '$.owner_id') = ${employeeId})`,
      dependents,
    })
  }
}
