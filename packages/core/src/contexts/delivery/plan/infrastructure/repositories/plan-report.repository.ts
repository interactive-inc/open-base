import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { planReportRevisions as reports } from "@open-base/core/database/schema/delivery/plan"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { PlanReportChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-report-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import { PlanReportEntity } from "@open-base/core/delivery/plan/domain/entities/plan-report.entity"
import { z } from "zod"

/** 保存した版のJSONの形。案件、報告した人、状態は、一覧と照合で読むために版ごとに残す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  phase_id: z.string(),
  reported_on: z.string(),
  minutes: z.number(),
  work: z.string(),
  issues: z.string(),
  action: z.enum(["record", "correct", "void"]),
  reason: z.string(),
  project_id: z.string(),
  reporter_id: z.string(),
  status: z.enum(["recorded", "void"]),
})

const storage = { table: reports, target: null }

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

/** 作業報告の版を保存する。 */
export class PlanReportRepository {
  constructor(private readonly c: Context) {}

  private get hidden() {
    return new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.access.employeeId ?? null,
    })
  }

  /** 作業報告の版を一覧する。`from` と `to` は報告の日で絞る。 */
  list(query: PlanReportQuery) {
    const conditions: SQL[] = [sql`${field("project_id")} NOT IN (${this.hidden})`]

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

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`(instr(lower(${field("work")}), lower(${search})) > 0
            OR instr(lower(${field("issues")}), lower(${search})) > 0)`,
        scope: sql.join(conditions, sql` AND `),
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
      owner: sql`json_extract(${reports.snapshotJson}, '$.project_id') NOT IN (${this.hidden}) AND json_extract(${reports.snapshotJson}, '$.reporter_id') = ${employeeId}`,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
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
  async latest(id: string): Promise<PlanReportEntity | null> {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.snapshot_json FROM ${reports} current
          WHERE current.record_id = ${id} AND ${field("project_id")} NOT IN (${this.hidden}) AND ${latest}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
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
    return this.c.var.revisions.save(storage, {
      references: [batchGuard(this.c.env.DB, sql`${report.projectId} NOT IN (${this.hidden})`)],
      command: this.toRow(report),
      key,
    })
  }

  /** 作業報告を全ての版ごと消す。読んだ後に版が足されていれば `reference_unavailable` を返す。 */
  async delete(report: PlanReportEntity) {
    const result = await this.c.var.revisions.delete(storage, {
      owner: sql`json_extract(${reports.snapshotJson}, '$.project_id') NOT IN (${this.hidden})`,
      id: report.id,
      expected_revision: report.revision,
    })

    return result instanceof ApplicationError
      ? new ConflictError("reference_unavailable", undefined, { cause: result })
      : result
  }

  private toRow(report: PlanReportEntity): z.infer<typeof rowSchema> {
    return {
      id: report.id,
      expected_revision: report.version.expected_revision,
      phase_id: report.version.phase_id,
      reported_on: report.version.reported_on,
      minutes: report.version.minutes,
      work: report.version.work,
      issues: report.version.issues,
      action: report.version.action,
      reason: report.version.reason,
      project_id: report.projectId,
      reporter_id: report.reporterId,
      status: report.status,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>): PlanReportEntity {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const report = new PlanReportEntity({
      version: new PlanReportChangeValue(omitKeys(stored, ["project_id", "reporter_id", "status"])),
      projectId: stored.project_id,
      reporterId: stored.reporter_id,
    })

    if (stored.status !== report.status) {
      throw new Error("inconsistent plan report")
    }

    return report
  }
}
