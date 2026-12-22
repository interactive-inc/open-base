import type { Context } from "@open-base/core/lib/database/execution-context"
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
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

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
  static revisionOf(entity: TargetEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      title: entity.title,
      scope: entity.scope,
      starts_on: entity.startsOn,
      ends_on: entity.endsOn,
      amount_yen: entity.amountYen,
      owner_id: entity.ownerId,
      objective: entity.objective,
      visibility: entity.visibility,
      action: entity.action,
      created_by: entity.createdBy,
      status: entity.status,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}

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
    return this.c.var.revisions.read<TargetRecord>(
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
    const loaded = await this.c.var.revisions.load(targets, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { record: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 目標の最新の版。 */
  async latest(id: string): Promise<TargetLatest | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${targets} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = result?.results[0]
    return row ? { revision: row.revision, record: parse(row) } : null
  }

  /** 目標の最新の版が指定の版のまま有効で、記録する人が管理できることを、保存と同じバッチで確かめる文。 */
  requireManageable(id: string, revision: number, employeeId: string) {
    return batchGuard(this.c.env.DB, manageableTargetSql(id, revision, employeeId))
  }

  save(target: TargetEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: TargetRepository.revisionOf(target),
      key,
      references,
    })
  }

  /**
   * 目標を全ての版ごと消し、消したことを同じバッチで監査に残す。最新の版の登録した人か今の責任者だけが消せ、他の人の
   * 目標は無いものとして扱う。`dependents` はこの目標にしか意味を持たない記録（見込みの写し）を消す文。
   */
  delete(
    command: RevisionToDelete,
    employeeId: string,
    dependents: readonly D1PreparedStatement[],
  ) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`(json_extract(${targets.snapshotJson}, '$.created_by') = ${employeeId}
        OR json_extract(${targets.snapshotJson}, '$.owner_id') = ${employeeId})`,
      dependents,
    })
  }
}
