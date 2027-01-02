import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { planPhaseRevisions as phases } from "@open-base/core/database/schema/delivery/plan"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"
import { PlanGraphValue } from "@open-base/core/delivery/plan/domain/values/plan-graph.value"
import { PlanScheduleValue } from "@open-base/core/delivery/plan/domain/values/plan-schedule.value"
import { z } from "zod"

/** 保存した版のJSONの形。`depth` と `status` は、一覧と trigger が読むために版ごとに残す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  project_id: z.string(),
  parent_id: z.string().nullable(),
  kind: z.enum(["phase", "milestone"]),
  name: z.string(),
  description: z.string(),
  assignee_id: z.string().nullable(),
  starts_on: z.string(),
  ends_on: z.string(),
  depends_on: z.array(z.string()).default([]),
  dependency_rules: z
    .array(
      z.strictObject({
        phase_id: z.string(),
        relation: z.enum(["finish_start", "start_start", "finish_finish", "start_finish"]),
        lag_days: z.number(),
      }),
    )
    .optional(),
  progress: z.enum(["not_started", "in_progress", "done"]),
  action: z.enum(["register", "revise", "cancel"]),
  reason: z.string(),
  depth: z.number(),
  status: z.enum(["active", "cancelled"]),
})

const storage = { table: phases, target: null }

type PlanPhaseQuery = CatalogQuery &
  Readonly<{
    project_id?: string
    parent_id?: string
    overdue_on?: string | undefined
    baseline_revision?: number | undefined
  }>

/** 最新の版の条件。表の別名 `alias` の行が、その記録の最新の版か。 */
const latest = (name: string) =>
  sql`${sql.identifier(name)}.revision = (SELECT max(head.revision) FROM ${phases} head
    WHERE head.record_id = ${sql.identifier(name)}.record_id)`

/** 工程と節目の版を保存する。 */
export class PlanPhaseRepository {
  constructor(private readonly c: Context) {}

  private get hidden() {
    return new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.access.employeeId ?? null,
    })
  }

  /**
   * 工程と節目の版を一覧する。履歴でない一覧は、最初の版の予定を当初の予定として並べ、現在の予定との
   * 差を日数で返す。
   */
  async list(query: PlanPhaseQuery) {
    const current = alias(phases, "current")
    const first = alias(phases, "first")

    const conditions: Array<SQL | undefined> = [
      sql`json_extract(${current.snapshotJson}, '$.project_id') NOT IN (${this.hidden})`,
      query.id === undefined ? undefined : eq(current.recordId, query.id),
      query.project_id === undefined
        ? undefined
        : sql`json_extract(${current.snapshotJson}, '$.project_id') = ${query.project_id}`,
      query.parent_id === undefined
        ? undefined
        : sql`json_extract(${current.snapshotJson}, '$.parent_id') = ${query.parent_id}`,
      query.search === undefined
        ? undefined
        : sql`instr(lower(json_extract(${current.snapshotJson}, '$.name')), lower(${query.search})) > 0`,
      query.overdue_on === undefined
        ? undefined
        : sql`json_extract(${current.snapshotJson},'$.ends_on') < ${query.overdue_on}
        AND json_extract(${current.snapshotJson},'$.status')='active'
        AND json_extract(${current.snapshotJson},'$.progress')<>'done'`,
      query.history ? undefined : latest("current"),
    ]

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({
          record_id: current.recordId,
          revision: current.revision,
          snapshot_json: current.snapshotJson,
          actor_account_id: current.actorAccountId,
          recorded_at: current.recordedAt,
          request_id: current.requestId,
          baseline_starts_on: sql<string>`json_extract(${first.snapshotJson}, '$.starts_on')`.as(
            "baseline_starts_on",
          ),
          baseline_ends_on: sql<string>`json_extract(${first.snapshotJson}, '$.ends_on')`.as(
            "baseline_ends_on",
          ),
        })
        .from(current)
        .innerJoin(
          first,
          and(
            eq(first.recordId, current.recordId),
            eq(first.revision, query.baseline_revision ?? 1),
          ),
        )
        .where(and(...conditions))
        .orderBy(asc(current.recordId), desc(current.revision))
        .limit(query.limit)
        .offset(query.offset),
    )

    const result = (
      await this.c.env.DB.batch<{
        record_id: string
        revision: number
        snapshot_json: string
        actor_account_id: string
        recorded_at: string
        request_id: string
        baseline_starts_on: string
        baseline_ends_on: string
      }>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    if (!result) {
      throw new Error("plan_phase_read_unavailable")
    }

    return result.results.map((row) => {
      const record = omitKeys(rowSchema.parse(JSON.parse(row.snapshot_json)), ["expected_revision"])

      const baseline = new PlanScheduleValue({
        starts_on: row.baseline_starts_on,
        ends_on: row.baseline_ends_on,
      })

      return {
        ...record,
        ...(query.baseline_revision === undefined
          ? {}
          : { baseline_revision: query.baseline_revision }),
        record_id: row.record_id,
        revision: row.revision,
        actor_account_id: row.actor_account_id,
        recorded_at: row.recorded_at,
        request_id: row.request_id,
        ...(query.history
          ? {}
          : { baseline, ...new PlanScheduleValue(record).varianceFrom(baseline) }),
      }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(phases, {
      id,
      key,
      compare: "latest",
      owner: sql`json_extract(${phases.snapshotJson}, '$.project_id') NOT IN (${this.hidden})`,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 工程の最新の版。 */
  async latest(id: string): Promise<PlanPhaseEntity | null> {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${phases} WHERE record_id = ${id} AND json_extract(snapshot_json, '$.project_id') NOT IN (${this.hidden})
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /** 案件の工程と節目を、取り消したものも含めて最新の版で読む。上限より一つ多く読み、読み切れないことを返す。 */
  async graph(projectId: string): Promise<PlanGraphValue> {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.snapshot_json FROM ${phases} current
          WHERE json_extract(current.snapshot_json, '$.project_id') = ${projectId} AND ${projectId} NOT IN (${this.hidden}) AND ${latest("current")}
          ORDER BY current.record_id LIMIT ${PlanGraphValue.readLimit}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return new PlanGraphValue({ phases: (result?.results ?? []).map((row) => this.restore(row)) })
  }

  save(phase: PlanPhaseEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      references: [
        batchGuard(this.c.env.DB, sql`${phase.version.project_id} NOT IN (${this.hidden})`),
      ],
      command: this.toRow(phase),
      key,
    })
  }

  /**
   * 工程を全ての版ごと消す。読んだ版が今も最新であることを同じバッチで確かめ、間に
   * 版が足されていれば `reference_unavailable` を返す。子、後の工程、作業報告が残れば trigger が拒否し
   * `plan_phase_referenced` を返す。
   */
  async delete(phase: PlanPhaseEntity) {
    const result = await this.c.var.revisions.delete(storage, {
      owner: sql`json_extract(${phases.snapshotJson}, '$.project_id') NOT IN (${this.hidden})`,
      id: phase.id,
      expected_revision: phase.revision,
    })

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("plan_phase_referenced", undefined, { cause: result })
    }

    return result instanceof ApplicationError
      ? new ConflictError("reference_unavailable", undefined, { cause: result })
      : result
  }

  private toRow(phase: PlanPhaseEntity): z.infer<typeof rowSchema> {
    return {
      id: phase.id,
      expected_revision: phase.version.expected_revision,
      project_id: phase.version.project_id,
      parent_id: phase.version.parent_id,
      kind: phase.version.kind,
      name: phase.version.name,
      description: phase.version.description,
      assignee_id: phase.version.assignee_id,
      starts_on: phase.version.starts_on,
      ends_on: phase.version.ends_on,
      depends_on: phase.version.depends_on,
      dependency_rules: phase.version.dependency_rules,
      progress: phase.version.progress,
      action: phase.version.action,
      reason: phase.version.reason,
      depth: phase.depth,
      status: phase.status,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>): PlanPhaseEntity {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const phase = new PlanPhaseEntity({
      version: new PlanPhaseChangeValue(omitKeys(stored, ["depth", "status"])),
      depth: stored.depth,
    })

    if (stored.status !== phase.status) {
      throw new Error("inconsistent plan phase")
    }

    return phase
  }
}
