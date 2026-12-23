import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { objectiveRevisions as objectives } from "@open-base/core/database/schema/goal/objective"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"
import { omitKeys } from "@open-base/core/lib/utils"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  level: z.enum(["company", "organization"]),
  title: z.string(),
  description: z.string(),
  organization_id: z.string(),
  owner_id: z.string(),
  starts_on: z.string(),
  ends_on: z.string(),
  parent: z.strictObject({ id: z.string(), revision: z.number() }).nullable(),
  /** 範囲を書いていない版は、登録した人と責任者だけが閲覧できる。 */
  visibility: z
    .strictObject({ organization: z.boolean(), viewer_ids: z.array(z.string()) })
    .default({ organization: false, viewer_ids: [] }),
  action: z.enum(["register", "amend", "close", "cancel"]),
  created_by: z.uuid(),
  status: z.enum(["active", "closed", "cancelled"]),
  reason: z.string().optional(),
})

const storage = { table: objectives, target: null }

type ObjectiveQuery = CatalogQuery &
  Readonly<{ organization_id?: string; parent_id?: string; active_on?: string }>

export class ObjectiveRepository {
  constructor(private readonly c: Context) {}

  /**
   * 読む人が閲覧の範囲に入る目標だけを返す。範囲は最新の版で決めるので、範囲から外れた人には過去の版も返さない。
   * `active_on` はその日を期間に含む目標、`parent_id` はその目標を上位に持つ目標に絞る。
   */
  list(query: ObjectiveQuery, viewer: ObjectiveViewer) {
    const conditions: SQL[] = [this.visibleTo(sql`current.record_id`, viewer)]

    if (query.organization_id !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.organization_id') = ${query.organization_id}`,
      )
    }

    if (query.parent_id !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.parent.id') = ${query.parent_id}`)
    }

    if (query.active_on !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
        AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`)
    }

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 目標の最新の版。 */
  async latest(id: string) {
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

    return row ? this.restore(row) : null
  }

  /**
   * 指定の目標から上位の目標を、最新の版で順にたどる。上限の段数より一段多く読み、深すぎる階層と循環を呼ぶ側が判定できるようにする。
   */
  async ancestors(id: string): Promise<readonly ObjectiveEntity[]> {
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
            WHERE chain.depth <= ${ObjectiveEntity.MAX_DEPTH} AND json_extract(step.snapshot_json, '$.parent.id') IS NOT NULL
          )
          SELECT found.revision, found.snapshot_json FROM chain
          JOIN ${objectives} found ON found.record_id = chain.id AND found.revision = ${latest("found")}
          ORDER BY chain.depth`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => this.restore(row))
  }

  /**
   * 版を一つ足す。`ancestors` は確かめた上位の目標と、たどったときの最新の版。二人が同時に付け替えると循環しうるので、
   * 保存までにどれかの版が変わっていれば同じバッチで取り消す。閲覧の範囲と状態も版で決まるので、これで守られる。
   */
  save(objective: ObjectiveEntity, key: string, ancestors: readonly ObjectiveEntity[]) {
    const read = ancestors.map((step) => ({ id: step.id, revision: step.revision }))

    return this.c.var.revisions.save(storage, {
      command: this.toRow(objective),
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(read)}) item
            WHERE (SELECT max(revision) FROM ${objectives} WHERE record_id = json_extract(item.value, '$.id'))
              IS NOT json_extract(item.value, '$.revision'))`,
        ),
      ],
    })
  }

  /**
   * 目標を全ての版ごと消す。閲覧の範囲に入る人なら消せる。最新の版で
   * 上位に置く目標、指標、実績値が残る目標は trigger が拒否する。
   */
  delete(command: RevisionToDelete, viewer: ObjectiveViewer) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: this.visibleTo(sql`${objectives.recordId}`, viewer),
    })
  }

  /** 参照する目標の版があり、最新の版が有効で、参照する人が閲覧の範囲に入るか。閲覧できない目標は、無い目標と区別しない。 */
  isReferable(reference: Readonly<{ id: string; revision: number }>, viewer: ObjectiveViewer) {
    const id = sql`${reference.id}`

    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${objectives} WHERE record_id = ${reference.id} AND revision = ${reference.revision})
    AND ${this.active(id)}
    AND ${this.visibleTo(id, viewer)}`,
    )
  }

  /** 目標の最新の版が有効か。指標と実績値の保存も、この条件を同じバッチで確かめる。 */
  active(objectiveId: SQL) {
    return this.latestMatches(
      objectiveId,
      sql`json_extract(scope.snapshot_json, '$.status') = 'active'`,
    )
  }

  /** 目標が有効で、登録した人か今の責任者か。`ObjectiveEntity.isManagedBy` と同じ条件。 */
  managedBy(objectiveId: SQL, employeeId: string) {
    return this.latestMatches(
      objectiveId,
      sql`json_extract(scope.snapshot_json, '$.status') = 'active' AND ${this.manager(employeeId)}`,
    )
  }

  /**
   * 目標の最新の版の閲覧の範囲に、読む人が入るか。`ObjectiveEntity.isVisibleTo` と同じ条件で、範囲は最新の版で決める。
   * 主務の組織が無い人は、組織の範囲には入らない。
   */
  visibleTo(objectiveId: SQL, viewer: ObjectiveViewer) {
    return this.latestMatches(
      objectiveId,
      sql`(${this.manager(viewer.employeeId)}
      OR EXISTS (SELECT 1 FROM json_each(scope.snapshot_json, '$.visibility.viewer_ids') named
        WHERE named.value = ${viewer.employeeId})
      OR (json_extract(scope.snapshot_json, '$.visibility.organization') = 1
        AND json_extract(scope.snapshot_json, '$.organization_id') = ${viewer.organizationUnitId}))`,
    )
  }

  private manager(employeeId: string) {
    return sql`(json_extract(scope.snapshot_json, '$.created_by') = ${employeeId}
    OR json_extract(scope.snapshot_json, '$.owner_id') = ${employeeId})`
  }

  /** 目標の最新の版が条件を満たすか。条件は最新の版を別名 `scope` で参照する。 */
  private latestMatches(objectiveId: SQL, condition: SQL) {
    return sql`EXISTS (SELECT 1 FROM ${objectives} scope WHERE scope.record_id = ${objectiveId}
    AND scope.revision = (SELECT max(head.revision) FROM ${objectives} head WHERE head.record_id = scope.record_id)
    AND ${condition})`
  }

  private toRow(objective: ObjectiveEntity): z.infer<typeof rowSchema> {
    return {
      id: objective.id,
      expected_revision: objective.version.expected_revision,
      level: objective.version.level,
      title: objective.version.title,
      description: objective.version.description,
      organization_id: objective.version.organization_id,
      owner_id: objective.version.owner_id,
      starts_on: objective.version.starts_on,
      ends_on: objective.version.ends_on,
      parent: objective.version.parent,
      visibility: objective.version.visibility,
      action: objective.version.action,
      created_by: objective.createdBy,
      status: objective.status,
      reason: objective.version.reason,
    }
  }

  /** 保存したJSONから目標の版を組み立てる。状態は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    const objective = new ObjectiveEntity({
      version: new ObjectiveChangeValue(omitKeys(row, ["created_by", "status"])),
      createdBy: row.created_by,
    })

    if (objective.status !== row.status) {
      throw new Error("inconsistent objective")
    }

    return objective
  }
}
