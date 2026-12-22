import { type ObjectiveReference } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { objectiveRevisions as objectives } from "@open-base/core/database/schema/goal/objective/objectives"
import {
  objectiveSnapshotSchema,
  type ObjectiveEntity,
  type ObjectiveSnapshot,
} from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { latestObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/latest-objective-sql"
import { objectiveManagerSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/objective-manager-sql"
import { referencedObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/referenced-objective-sql"
import { visibleObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/visible-objective-sql"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: objectives, target: "objective" }
const parse = (row: { snapshot_json: string }) =>
  objectiveSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export type ObjectiveQuery = CatalogQuery &
  Readonly<{ organization_id?: string; parent_id?: string; active_on?: string }>

/** 上位の目標をたどった一段。`revision` はたどった時点の最新の版。 */
export type ObjectiveAncestor = Readonly<{ revision: number; snapshot: ObjectiveSnapshot }>

export class ObjectiveRepository {
  constructor(private readonly c: Context) {}

  /**
   * 読む人が閲覧の範囲に入る目標だけを返す。範囲は最新の版で決めるので、範囲から外れた人には過去の版も返さない。
   * `active_on` はその日を期間に含む目標、`parent_id` はその目標を上位に持つ目標に絞る。
   */
  list(query: ObjectiveQuery, viewer: ObjectiveViewer) {
    const conditions: SQL[] = [visibleObjectiveSql(sql`current.record_id`, viewer)]
    if (query.organization_id !== undefined)
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.organization_id') = ${query.organization_id}`,
      )
    if (query.parent_id !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.parent.id') = ${query.parent_id}`)
    if (query.active_on !== undefined)
      conditions.push(sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
        AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`)
    return this.c.var.revisions.read<ObjectiveSnapshot>(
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
    const loaded = await this.c.var.revisions.load(objectives, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 目標の最新の版。 */
  async latest(id: string): Promise<ObjectiveAncestor | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${objectives} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /**
   * 指定の目標から上位の目標を、最新の版で順にたどる。上限の段数より一段多く読み、深すぎる階層と循環を呼ぶ側が判定できるようにする。
   */
  async ancestors(id: string): Promise<readonly ObjectiveAncestor[]> {
    const latest = (alias: string) =>
      sql`(SELECT max(head.revision) FROM ${objectives} head WHERE head.record_id = ${sql.identifier(alias)}.record_id)`
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`WITH RECURSIVE chain(id, depth) AS (
            SELECT ${id}, 1
            UNION ALL
            SELECT json_extract(step.snapshot_json, '$.parent.id'), chain.depth + 1
            FROM chain JOIN ${objectives} step ON step.record_id = chain.id AND step.revision = ${latest("step")}
            WHERE chain.depth <= ${objectiveFieldsRules.MAX_OBJECTIVE_DEPTH} AND json_extract(step.snapshot_json, '$.parent.id') IS NOT NULL
          )
          SELECT found.revision, found.snapshot_json FROM chain
          JOIN ${objectives} found ON found.record_id = chain.id AND found.revision = ${latest("found")}
          ORDER BY chain.depth`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results ?? []).map((row) => ({ revision: row.revision, snapshot: parse(row) }))
  }

  /** 参照する目標の版があり、最新の版が有効で、読む人が閲覧の範囲に入ることを、保存と同じバッチで確かめる文。 */
  requireVisible(reference: ObjectiveReference, viewer: ObjectiveViewer) {
    return batchGuard(this.c.env.DB, referencedObjectiveSql(reference, viewer))
  }

  /** 目標の最新の版が有効で、記録する人が登録した人か今の責任者であることを、保存と同じバッチで確かめる文。 */
  requireManageable(objectiveId: string, employeeId: string) {
    return batchGuard(
      this.c.env.DB,
      latestObjectiveSql(
        sql`${objectiveId}`,
        sql`json_extract(scope.snapshot_json, '$.status') = 'active' AND ${objectiveManagerSql(employeeId)}`,
      ),
    )
  }

  /** たどった上位の目標の最新の版が、保存するまで変わらないことを確かめる文。同時の付け替えによる循環を防ぐ。 */
  requireUnchanged(chain: ReadonlyArray<{ id: string; revision: number }>) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(chain)}) item
        WHERE (SELECT max(revision) FROM ${objectives} WHERE record_id = json_extract(item.value, '$.id'))
          IS NOT json_extract(item.value, '$.revision'))`,
    )
  }

  save(objective: ObjectiveEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: objective.id,
      expected_revision: objective.baseRevision,
      level: objective.level,
      title: objective.title,
      description: objective.description,
      organization_id: objective.organizationId,
      owner_id: objective.ownerId,
      starts_on: objective.startsOn,
      ends_on: objective.endsOn,
      parent: objective.parent,
      visibility: objective.visibility,
      action: objective.action,
      created_by: objective.createdBy,
      status: objective.status,
      reason: objective.reason,
    }
    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }

  /**
   * 目標を全ての版ごと消し、消したことを同じバッチで監査に残す。最新の版の登録した人か今の責任者だけが消せる。最新の版で
   * 上位に置く目標、指標、実績値が残る目標は trigger が拒否する。他の業務からの参照は `references` で確かめる。
   */
  delete(
    command: RevisionToDelete,
    employeeId: string,
    references: readonly D1PreparedStatement[],
  ) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`(json_extract(${objectives.snapshotJson}, '$.created_by') = ${employeeId}
        OR json_extract(${objectives.snapshotJson}, '$.owner_id') = ${employeeId})`,
      references,
    })
  }
}
