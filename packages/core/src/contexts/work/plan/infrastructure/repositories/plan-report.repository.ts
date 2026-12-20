import { sql, type SQL } from "drizzle-orm"
import { planReportRevisions as reports } from "@open-base/core/database/schema/work/plan/plans"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  planReportSnapshotSchema,
  type PlanReportEntity,
  type PlanReportSnapshot,
} from "@open-base/core/work/plan/domain/entities/plan-report.entity"

const storage = { table: reports, target: "plan_report" }
const parse = (row: { snapshot_json: string }) =>
  planReportSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 作業報告の最新の版。`revision` は読んだ時点の最新の版。 */
export type PlanReportVersion = Readonly<{ revision: number; snapshot: PlanReportSnapshot }>

/** 最新の版の条件。表の別名 `current` の行が、その記録の最新の版か。 */
const latest = sql`current.revision = (SELECT max(head.revision) FROM ${reports} head WHERE head.record_id = current.record_id)`

export type PlanReportQuery = CatalogQuery &
  Readonly<{
    project_id?: string
    phase_id?: string
    reporter_id?: string
    from?: string
    to?: string
  }>

/** 一覧と検査で読む項目。式の索引に合うよう、JSONの経路は文に固定して書く。 */
const fields = {
  project_id: sql`json_extract(current.snapshot_json, '$.project_id')`,
  phase_id: sql`json_extract(current.snapshot_json, '$.phase_id')`,
  reporter_id: sql`json_extract(current.snapshot_json, '$.reporter_id')`,
  reported_on: sql`json_extract(current.snapshot_json, '$.reported_on')`,
  status: sql`json_extract(current.snapshot_json, '$.status')`,
  work: sql`json_extract(current.snapshot_json, '$.work')`,
  issues: sql`json_extract(current.snapshot_json, '$.issues')`,
}
const field = (name: keyof typeof fields) => fields[name]

export class PlanReportRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 作業報告の版を一覧し、読んだ版を監査に残す。`from` と `to` は報告の日で絞る。 */
  list(query: PlanReportQuery) {
    const conditions: SQL[] = []
    for (const name of ["project_id", "phase_id", "reporter_id"] as const) {
      const value = query[name]
      if (value !== undefined) conditions.push(sql`${field(name)} = ${value}`)
    }
    if (query.from !== undefined) conditions.push(sql`${field("reported_on")} >= ${query.from}`)
    if (query.to !== undefined) conditions.push(sql`${field("reported_on")} <= ${query.to}`)
    return readCatalogRevisions<PlanReportSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`(instr(lower(${field("work")}), lower(${search})) > 0
            OR instr(lower(${field("issues")}), lower(${search})) > 0)`,
        scope: conditions.length > 0 ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )
  }

  /** 書込みの前に、同じ冪等キーの版と最新の版を、報告した本人の記録に限って読む。 */
  async load(id: string, key: string, employeeId: string) {
    const { replay, current } = await loadCatalogRevision(this.c, reports, {
      id,
      key,
      compare: "latest",
      owner: sql`json_extract(${reports.snapshotJson}, '$.reporter_id') = ${employeeId}`,
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 同じ人が同じ工程の同じ日に、取り消していない報告を持つか。 */
  async hasRecorded(phaseId: string, employeeId: string, reportedOn: string) {
    const { db, guards } = this.c
    const [result] = await db.batch<{ found: number }>([
      toD1Statement(
        db,
        sql`SELECT EXISTS (SELECT 1 FROM ${reports} current
          WHERE ${field("phase_id")} = ${phaseId} AND ${field("reporter_id")} = ${employeeId}
            AND ${field("reported_on")} = ${reportedOn}
            AND ${latest} AND ${field("status")} = 'recorded') AS found`,
      ),
      ...guards,
    ])
    return result?.results[0]?.found === 1
  }

  /** 報告した本人の作業報告の最新の版。他の人の報告は無いものとして扱う。 */
  async latest(id: string, employeeId: string): Promise<PlanReportVersion | null> {
    const { db, guards } = this.c
    const [result] = await db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        db,
        sql`SELECT current.revision, current.snapshot_json FROM ${reports} current
          WHERE current.record_id = ${id} AND ${latest} AND ${field("reporter_id")} = ${employeeId}`,
      ),
      ...guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /** 最新の版でこの工程を指す作業報告が、取り消したものも含めて一件でもあるか。 */
  async hasAny(phaseId: string) {
    const { db, guards } = this.c
    const [result] = await db.batch<{ found: number }>([
      toD1Statement(
        db,
        sql`SELECT EXISTS (SELECT 1 FROM ${reports} current
          WHERE ${field("phase_id")} = ${phaseId} AND ${latest}) AS found`,
      ),
      ...guards,
    ])
    return result?.results[0]?.found === 1
  }

  save(report: PlanReportEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: report.snapshot, key, references })
  }

  /**
   * 作業報告を全ての版ごと消し、消したことを同じバッチで監査に残す。読んだ版が今も最新で、報告した人が変わっていない
   * ことを同じバッチで確かめ、間に版が足されていれば `reference_unavailable` を返す。
   */
  async delete(report: PlanReportVersion, references: readonly D1PreparedStatement[]) {
    const { db, guards } = this.c
    const id = report.snapshot.id
    const head = [
      ...guards,
      ...references,
      batchGuard(
        db,
        sql`EXISTS (SELECT 1 FROM ${reports} current WHERE current.record_id = ${id}
          AND current.revision = ${report.revision} AND ${latest}
          AND ${field("reporter_id")} = ${report.snapshot.reporter_id})`,
      ),
    ]
    try {
      const results = await db.batch([
        ...head,
        toD1Statement(db, sql`DELETE FROM ${reports} WHERE ${reports.recordId} = ${id}`),
        ...this.c.audit(storage.target, id, report.revision, `${storage.target}.record.deleted`),
      ])
      return { id, deleted_revisions: results[head.length]?.meta.changes ?? 0 }
    } catch (error) {
      if (error instanceof Error && /malformed JSON/i.test(error.message))
        return "reference_unavailable" as const
      throw error
    }
  }
}
