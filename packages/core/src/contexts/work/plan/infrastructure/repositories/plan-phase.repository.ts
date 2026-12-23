import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/work/plan/domain/values/plan-phase-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { planPhaseRevisions as phases } from "@open-base/core/database/schema/work/plan"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { PlanPhaseEntity } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import { PlanScheduleVarianceService } from "@open-base/core/work/plan/domain/services/plan-schedule-variance.service"
import { z } from "zod"

const planScheduleVarianceService = new PlanScheduleVarianceService()

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

const reason = z.string().trim().min(1).max(1000)

const unique = (values: readonly string[]) => new Set(values).size === values.length

/** 一つの工程が前に置ける工程の数の上限。 */
const MAX_PLAN_DEPENDENCIES = 50

/** 保存した工程の版。 */
const snapshotSchema = z
  .strictObject({
    id: id,
    expected_revision: expectedRevision,
    project_id: id,
    parent_id: id.nullable(),
    kind: z.enum(["phase", "milestone"]),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(3000),
    assignee_id: id.nullable(),
    starts_on: date,
    ends_on: date,
    depends_on: z
      .array(id)
      .max(MAX_PLAN_DEPENDENCIES)
      .refine(unique, "duplicate dependency")
      .default([]),
    progress: z.enum(["not_started", "in_progress", "done"]),
    action: z.enum(["register", "revise", "cancel"]),
    reason: reason,
    /** 木の中の段。親を持たない工程は1。登録した後は変えない。 */
    depth: z.number().int().min(1).max(PlanPhaseChangeValue.MAX_PLAN_DEPTH),
    status: z.enum(["active", "cancelled"]),
  })
  .refine(PlanPhaseChangeValue.isWellFormedPlanPhase, "invalid plan phase")

type PlanPhaseSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: phases, target: null }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

type PlanPhaseQuery = CatalogQuery & Readonly<{ project_id?: string; parent_id?: string }>

/** 工程の最新の版。`revision` は読んだ時点の最新の版。 */
type PlanPhaseVersion = Readonly<{ revision: number; snapshot: PlanPhaseSnapshot }>

/** 案件の工程を最新の版で読んだ結果。`truncated` は上限を超えて読み切れなかったこと。 */
type PlanPhaseGraph = Readonly<{ phases: readonly PlanPhaseVersion[]; truncated: boolean }>

/** 最新の版の条件。表の別名 `alias` の行が、その記録の最新の版か。 */
const latest = (name: string) =>
  sql`${sql.identifier(name)}.revision = (SELECT max(head.revision) FROM ${phases} head
    WHERE head.record_id = ${sql.identifier(name)}.record_id)`

export class PlanPhaseRepository {
  constructor(private readonly c: Context) {}

  /**
   * 工程と節目の版を一覧する。履歴でない一覧は、最初の版の予定を当初の予定として並べ、現在の予定との
   * 差を日数で返す。
   */
  async list(query: PlanPhaseQuery) {
    const current = alias(phases, "current")
    const first = alias(phases, "first")

    const conditions: Array<SQL | undefined> = [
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
        .innerJoin(first, and(eq(first.recordId, current.recordId), eq(first.revision, 1)))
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
      const record = omitKeys(parse(row), ["expected_revision"])
      const baseline = { starts_on: row.baseline_starts_on, ends_on: row.baseline_ends_on }

      return {
        ...record,
        record_id: row.record_id,
        revision: row.revision,
        actor_account_id: row.actor_account_id,
        recorded_at: row.recorded_at,
        request_id: row.request_id,
        ...(query.history
          ? {}
          : { baseline, ...planScheduleVarianceService.comparePlanSchedule(baseline, record) }),
      }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(phases, {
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

  /** 工程の最新の版。 */
  async latest(id: string): Promise<PlanPhaseVersion | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${phases} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /** 案件の工程と節目を、取り消したものも含めて最新の版で読む。上限より一つ多く読み、読み切れないことを返す。 */
  async graph(projectId: string): Promise<PlanPhaseGraph> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.revision, current.snapshot_json FROM ${phases} current
          WHERE json_extract(current.snapshot_json, '$.project_id') = ${projectId} AND ${latest("current")}
          ORDER BY current.record_id LIMIT ${PlanPhaseChangeValue.MAX_PLAN_PHASES + 1}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []

    return {
      phases: rows
        .slice(0, PlanPhaseChangeValue.MAX_PLAN_PHASES)
        .map((row) => ({ revision: row.revision, snapshot: parse(row) })),
      truncated: rows.length > PlanPhaseChangeValue.MAX_PLAN_PHASES,
    }
  }

  save(phase: PlanPhaseEntity, key: string) {
    const command = {
      id: phase.id,
      expected_revision: phase.baseRevision,
      project_id: phase.projectId,
      parent_id: phase.parentId,
      kind: phase.kind,
      name: phase.name,
      description: phase.description,
      assignee_id: phase.assigneeId,
      starts_on: phase.startsOn,
      ends_on: phase.endsOn,
      depends_on: phase.dependsOn,
      progress: phase.progress,
      action: phase.action,
      reason: phase.reason,
      depth: phase.depth,
      status: phase.status,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /**
   * 工程を全ての版ごと消す。読んだ版が今も最新であることを同じバッチで確かめ、間に
   * 版が足されていれば `reference_unavailable` を返す。子、後の工程、作業報告が残れば trigger が拒否し
   * `plan_phase_referenced` を返す。
   */
  async delete(phase: PlanPhaseVersion) {
    const result = await this.c.var.revisions.delete(storage, {
      id: phase.snapshot.id,
      expected_revision: phase.revision,
    })

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("plan_phase_referenced", undefined, { cause: result })
    }

    return result instanceof ApplicationError
      ? new ConflictError("reference_unavailable", undefined, { cause: result })
      : result
  }
}
