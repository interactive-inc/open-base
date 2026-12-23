import { reportingInputRules } from "@open-base/core/compliance/incident/lib/reporting-input-rules"
import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"
import { z } from "zod"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { incidentReports as reports } from "@open-base/core/database/schema/compliance/incident"
import type { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: reports, target: "incident_report" }

/** 保存する報告か通知の記録。 */
const incidentReportRecordSchema = z.strictObject({
  id: incidentFields.id,
  expected_revision: z.literal(0),
  incident_id: incidentFields.id,
  kind: z.enum(reportingInputRules.INCIDENT_REPORT_KINDS),
  recipient: z.strictObject({
    type: z.enum(["regulator", "affected_people", "other"]),
    description: incidentFields.text(500).nullable(),
  }),
  sent_at: incidentFields.instant,
  content: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: incidentFields.id,
      sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: z.string().regex(/^[0-9a-f]{64}$/u) }),
  ]),
  note: incidentFields.text(1000).nullable(),
  corrects_id: incidentFields.id.nullable(),
})

type IncidentReportRecord = z.infer<typeof incidentReportRecordSchema>

const parse = (row: { snapshot_json: string }) =>
  incidentReportRecordSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む記録の数。 */
const PAGE = 500

export class IncidentReportRepository {
  constructor(private readonly c: Context) {}

  /**
   * 事故ごとの報告と通知の記録をすべて読む。訂正された記録も残して返す。読んだ識別子だけを監査に残す。事故の
   * 識別子の一覧は一つのJSONの値で渡す。
   */
  async listFor(incidentIds: readonly string[]) {
    if (incidentIds.length === 0) {
      return []
    }

    const ids = JSON.stringify([...new Set(incidentIds)])

    const rows: Array<
      Omit<IncidentReportRecord, "expected_revision"> & {
        record_id: string
        revision: number
        recorded_at: string
        actor_account_id: string
      }
    > = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions.read<IncidentReportRecord>(
        {
          ...storage,
          predicate: () => sql`0`,
          scope: sql`json_extract(current.snapshot_json, '$.incident_id') IN (SELECT value FROM json_each(${ids}))`,
        },
        { offset, limit: PAGE, history: false },
      )

      rows.push(...page)

      if (page.length < PAGE) {
        return rows
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(reports, {
      id,
      key,
      compare: "first",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 訂正する記録と、その記録をすでに訂正した記録があるかを一度に読む。 */
  async readCorrected(id: string) {
    const batch2 = await this.c.env.DB.batch<{ snapshot_json: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${reports} WHERE record_id = ${id} LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM ${reports}
          WHERE json_extract(snapshot_json, '$.corrects_id') = ${id} LIMIT 1`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const target = batch2[0]
    const corrections = batch2[1]
    const row = target?.results[0]

    return {
      corrected: row ? parse(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  /** 読んだ事故の版が最新のままであることを、保存と同じバッチで確かめる。 */
  save(report: IncidentReportEntity, key: string) {
    const command = {
      id: report.id,
      expected_revision: 0 as const,
      incident_id: report.incidentId,
      kind: report.kind,
      recipient: report.recipient,
      sent_at: report.sentAt,
      content: report.content,
      note: report.note,
      corrects_id: report.correctsId,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        new IncidentRepository(this.c).requireRevision(report.incidentId, report.incidentRevision),
      ],
    })
  }
}
