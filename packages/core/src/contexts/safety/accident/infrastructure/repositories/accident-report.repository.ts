import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sql } from "drizzle-orm"
import { accidentReportRevisions as reports } from "@open-base/core/database/schema/safety/accident/accidents"
import {
  AccidentChangeValue,
  type AccidentReport,
} from "@open-base/core/safety/accident/domain/values/accident-change.value"
import type { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: reports, target: "accident_report" }
const parse = (row: { snapshot_json: string }) =>
  AccidentChangeValue.accidentReportSchema.parse(JSON.parse(row.snapshot_json))

/** 労働者死傷病報告を出した記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class AccidentReportRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。指す災害で絞れる。 */
  list(
    query: Readonly<{
      id?: string
      accidentId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const accidentId = query.accidentId
    const page = omitKeys(query, ["accidentId"])
    return this.c.var.revisions.read<AccidentReport>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          accidentId === undefined
            ? undefined
            : sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.accident_ids')
                WHERE value = ${accidentId})`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(reports, { id, key, compare: "latest" })).replay
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${reports}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = rows?.results[0]
    return row ? { report: parse(row), revision: row.revision } : null
  }

  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${reports.revision}) FROM ${reports}
        WHERE ${reports.recordId} = ${id}) = ${revision}`,
    )
  }

  save(report: AccidentReportEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: report.id,
      expected_revision: report.baseRevision,
      kind: report.kind,
      accident_ids: report.accidentIds,
      quarter: report.quarter,
      submitted_on: report.submittedOn,
      reference: report.reference,
      document: report.document,
      recorded_on: report.recordedOn,
      status: report.status,
      reason: report.reason,
    }
    return this.c.var.revisions.save(storage, { command, key, references })
  }
}
