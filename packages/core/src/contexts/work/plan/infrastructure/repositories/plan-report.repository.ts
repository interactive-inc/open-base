import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { planReportRevisions as reports } from "@open-base/core/database/schema/work/plan"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { PlanReportEntity } from "@open-base/core/work/plan/domain/entities/plan-report.entity"
import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

const reason = z.string().trim().min(1).max(1000)

/** 一日の作業報告に書ける時間の上限（分）。 */
const MAX_PLAN_REPORT_MINUTES = 1440

/** 保存した作業報告の版。 */
const snapshotSchema = z.strictObject({
  id: id,
  expected_revision: expectedRevision,
  phase_id: id,
  reported_on: date,
  minutes: z.number().int().min(0).max(MAX_PLAN_REPORT_MINUTES),
  work: z.string().trim().min(1).max(3000),
  issues: z.string().trim().max(3000),
  action: z.enum(["record", "correct", "void"]),
  reason: reason,
  /** 工程を置いた案件。記録した後は変えない。 */
  project_id: z.uuid(),
  /** 報告した従業員。記録した後は変えない。 */
  reporter_id: z.uuid(),
  status: z.enum(["recorded", "void"]),
})

type PlanReportSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: reports, target: null }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 作業報告の最新の版。`revision` は読んだ時点の最新の版。 */
type PlanReportVersion = Readonly<{ revision: number; snapshot: PlanReportSnapshot }>

/** 最新の版の条件。表の別名 `current` の行が、その記録の最新の版か。 */
const latest = sql`current.revision = (SELECT max(head.revision) FROM ${reports} head WHERE head.record_id = current.record_id)`

type PlanReportQuery = CatalogQuery &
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
  constructor(private readonly c: Context) {}

  /** 作業報告の版を一覧する。`from` と `to` は報告の日で絞る。 */
  list(query: PlanReportQuery) {
    const conditions: SQL[] = []

    for (const name of ["project_id", "phase_id", "reporter_id"] as const) {
      const value = query[name]

      if (value !== undefined) {
        conditions.push(sql`${field(name)} = ${value}`)
      }
    }

    if (query.from !== undefined) {
      conditions.push(sql`${field("reported_on")} >= ${query.from}`)
    }

    if (query.to !== undefined) {
      conditions.push(sql`${field("reported_on")} <= ${query.to}`)
    }

    return this.c.var.revisions.read<PlanReportSnapshot>(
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
    const loaded = await this.c.var.revisions.load(reports, {
      id,
      key,
      compare: "latest",
      owner: sql`json_extract(${reports.snapshotJson}, '$.reporter_id') = ${employeeId}`,
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 同じ人が同じ工程の同じ日に、取り消していない報告を持つか。 */
  async hasRecorded(phaseId: string, employeeId: string, reportedOn: string) {
    const result = (
      await this.c.env.DB.batch<{ found: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT EXISTS (SELECT 1 FROM ${reports} current
          WHERE ${field("phase_id")} = ${phaseId} AND ${field("reporter_id")} = ${employeeId}
            AND ${field("reported_on")} = ${reportedOn}
            AND ${latest} AND ${field("status")} = 'recorded') AS found`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.found === 1
  }

  /** 作業報告の最新の版。 */
  async latest(id: string): Promise<PlanReportVersion | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.revision, current.snapshot_json FROM ${reports} current
          WHERE current.record_id = ${id} AND ${latest}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  /** 最新の版でこの工程を指す作業報告が、取り消したものも含めて一件でもあるか。 */
  async hasAny(phaseId: string) {
    const result = (
      await this.c.env.DB.batch<{ found: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT EXISTS (SELECT 1 FROM ${reports} current
          WHERE ${field("phase_id")} = ${phaseId} AND ${latest}) AS found`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.found === 1
  }

  save(report: PlanReportEntity, key: string) {
    const command = {
      id: report.id,
      expected_revision: report.baseRevision,
      phase_id: report.phaseId,
      reported_on: report.reportedOn,
      minutes: report.minutes,
      work: report.work,
      issues: report.issues,
      action: report.action,
      reason: report.reason,
      project_id: report.projectId,
      reporter_id: report.reporterId,
      status: report.status,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 作業報告を全ての版ごと消す。読んだ後に版が足されていれば `reference_unavailable` を返す。 */
  async delete(report: PlanReportVersion) {
    const result = await this.c.var.revisions.delete(storage, {
      id: report.snapshot.id,
      expected_revision: report.revision,
    })

    return result instanceof ApplicationError
      ? new ConflictError("reference_unavailable", undefined, { cause: result })
      : result
  }
}
