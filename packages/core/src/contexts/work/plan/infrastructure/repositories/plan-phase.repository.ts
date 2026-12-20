import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { planPhaseRevisions as phases } from "@open-base/core/database/schema/work/plan/plans"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { MAX_PLAN_PHASES } from "@open-base/core/work/plan/domain/plan-command"
import {
  planPhaseSnapshotSchema,
  type PlanPhaseEntity,
  type PlanPhaseSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import { comparePlanSchedule } from "@open-base/core/work/plan/domain/policies/plan-schedule-variance.policy"

const storage = { table: phases, target: "plan_phase" }
const parse = (row: { snapshot_json: string }) =>
  planPhaseSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export type PlanPhaseQuery = CatalogQuery & Readonly<{ project_id?: string; parent_id?: string }>

/** 工程の最新の版。`revision` は読んだ時点の最新の版。 */
export type PlanPhaseVersion = Readonly<{ revision: number; snapshot: PlanPhaseSnapshot }>

/** 案件の工程を最新の版で読んだ結果。`truncated` は上限を超えて読み切れなかったこと。 */
export type PlanPhaseGraph = Readonly<{ phases: readonly PlanPhaseVersion[]; truncated: boolean }>

/** 最新の版の条件。表の別名 `alias` の行が、その記録の最新の版か。 */
const latest = (name: string) =>
  sql`${sql.identifier(name)}.revision = (SELECT max(head.revision) FROM ${phases} head
    WHERE head.record_id = ${sql.identifier(name)}.record_id)`

export class PlanPhaseRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 工程と節目の版を一覧し、読んだ版を監査に残す。履歴でない一覧は、最初の版の予定を当初の予定として並べ、現在の予定との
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
      this.c.db,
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
    const [result] = await this.c.db.batch<{
      record_id: string
      revision: number
      snapshot_json: string
      actor_account_id: string
      recorded_at: string
      request_id: string
      baseline_starts_on: string
      baseline_ends_on: string
    }>([statement, ...this.c.guards])
    if (!result) throw new Error("plan_phase_read_unavailable")
    await this.c.disclose(
      storage.target,
      result.results.map((row) => ({ id: row.record_id, revision: row.revision })),
    )
    return result.results.map((row) => {
      const { expected_revision: _, ...record } = parse(row)
      const baseline = { starts_on: row.baseline_starts_on, ends_on: row.baseline_ends_on }
      return {
        ...record,
        record_id: row.record_id,
        revision: row.revision,
        actor_account_id: row.actor_account_id,
        recorded_at: row.recorded_at,
        request_id: row.request_id,
        ...(query.history ? {} : { baseline, ...comparePlanSchedule(baseline, record) }),
      }
    })
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, phases, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 工程の最新の版。 */
  async latest(id: string): Promise<PlanPhaseVersion | null> {
    const { db, guards } = this.c
    const [result] = await db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        db,
        sql`SELECT revision, snapshot_json FROM ${phases} WHERE record_id = ${id}
          ORDER BY revision DESC LIMIT 1`,
      ),
      ...guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /** 案件の工程と節目を、取り消したものも含めて最新の版で読む。上限より一つ多く読み、読み切れないことを返す。 */
  async graph(projectId: string): Promise<PlanPhaseGraph> {
    const { db, guards } = this.c
    const [result] = await db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        db,
        sql`SELECT current.revision, current.snapshot_json FROM ${phases} current
          WHERE json_extract(current.snapshot_json, '$.project_id') = ${projectId} AND ${latest("current")}
          ORDER BY current.record_id LIMIT ${MAX_PLAN_PHASES + 1}`,
      ),
      ...guards,
    ])
    const rows = result?.results ?? []
    return {
      phases: rows
        .slice(0, MAX_PLAN_PHASES)
        .map((row) => ({ revision: row.revision, snapshot: parse(row) })),
      truncated: rows.length > MAX_PLAN_PHASES,
    }
  }

  /** 工程の最新の版が有効で、記録する人がその担当者であることを、保存と同じバッチで確かめる文。 */
  requireAssigned(phaseId: string, employeeId: string) {
    return batchGuard(
      this.c.db,
      sql`EXISTS (SELECT 1 FROM ${phases} current WHERE current.record_id = ${phaseId} AND ${latest("current")}
        AND json_extract(current.snapshot_json, '$.status') = 'active'
        AND json_extract(current.snapshot_json, '$.assignee_id') = ${employeeId})`,
    )
  }

  save(phase: PlanPhaseEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: phase.snapshot, key, references })
  }

  /**
   * 工程を全ての版ごと消し、消したことを同じバッチで監査に残す。読んだ版が今も最新であることを同じバッチで確かめ、間に
   * 版が足されていれば `reference_unavailable` を返す。子、後の工程、作業報告が残れば trigger が拒否し
   * `plan_phase_referenced` を返す。
   */
  async delete(phase: PlanPhaseVersion, references: readonly D1PreparedStatement[]) {
    const { db, guards } = this.c
    const id = phase.snapshot.id
    const head = [
      ...guards,
      ...references,
      batchGuard(
        db,
        sql`(SELECT max(${phases.revision}) FROM ${phases} WHERE ${phases.recordId} = ${id}) = ${phase.revision}`,
      ),
    ]
    try {
      const results = await db.batch([
        ...head,
        toD1Statement(db, sql`DELETE FROM ${phases} WHERE ${phases.recordId} = ${id}`),
        ...this.c.audit(storage.target, id, phase.revision, `${storage.target}.record.deleted`),
      ])
      return { id, deleted_revisions: results[head.length]?.meta.changes ?? 0 }
    } catch (error) {
      if (error instanceof Error && /malformed JSON/i.test(error.message))
        return "reference_unavailable" as const
      if (error instanceof Error && /plan_phase_referenced/.test(error.message))
        return "plan_phase_referenced" as const
      throw error
    }
  }
}
