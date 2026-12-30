import { z } from "zod"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/system/attachment/interface/operations/system-attachment-links"
import { sql } from "drizzle-orm"
import { incidentReports as reports } from "@open-base/core/database/schema/compliance/incident"
import { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: reports, target: "incident_report" }

/** 保存する報告か通知の記録。 */
const incidentReportRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  incident_id: z.string(),
  kind: z.enum([
    "preliminary_report",
    "final_report",
    "gdpr_notification",
    "person_notice",
    "other",
  ]),
  recipient: z.strictObject({
    type: z.enum(["regulator", "affected_people", "other"]),
    description: z.string().nullable(),
  }),
  sent_at: z.string(),
  content: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("attachment"),
      attachment_id: z.string(),
      sha256: z.string(),
    }),
    z.strictObject({ type: z.literal("text_hash"), sha256: z.string() }),
  ]),
  note: z.string().nullable(),
  corrects_id: z.string().nullable(),
})

type IncidentReportRecord = z.infer<typeof incidentReportRecordSchema>

type Row = Omit<IncidentReportRecord, "expected_revision"> &
  Readonly<{ record_id: string; revision: number; recorded_at: string; actor_account_id: string }>

export class IncidentReportRepository {
  /** 一度に読む記録の数。 */
  private static readonly PAGE = 500

  constructor(private readonly c: Context) {}

  /**
   * 事故ごとの報告と通知の記録をすべて読む。訂正された記録も残して返す。読んだ識別子だけを監査に残す。事故の
   * 識別子の一覧は一つのJSONの値で渡す。`records` は応答に返す行、`reports` は期限の計算に使う同じ記録。
   */
  async listFor(incidentIds: readonly string[]) {
    if (incidentIds.length === 0) {
      return { records: [], reports: [] }
    }

    const ids = JSON.stringify([...new Set(incidentIds)])

    const rows: Row[] = []

    for (let offset = 0; ; offset += IncidentReportRepository.PAGE) {
      const page = await this.c.var.revisions.read<IncidentReportRecord>(
        {
          ...storage,
          predicate: () => sql`0`,
          scope: sql`json_extract(current.snapshot_json, '$.incident_id') IN (SELECT value FROM json_each(${ids}))`,
        },
        { offset, limit: IncidentReportRepository.PAGE, history: false },
      )

      rows.push(...page)

      if (page.length < IncidentReportRepository.PAGE) {
        return { records: rows, reports: rows.map((row) => this.fromRecord(row)) }
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(reports, {
      id,
      key,
      compare: "first",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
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
      corrected: row ? this.restore(row) : undefined,
      alreadyCorrected: (corrections?.results.length ?? 0) > 0,
    }
  }

  /**
   * `incidentRevision` は記録の前に読んだ事故の版。その版が最新のままであることを、保存と同じバッチで確かめる。
   * 送った書類の添付も同じバッチで紐付け、訂正の記録は、訂正する記録の書類をもう一度指せる。
   */
  async save(report: IncidentReportEntity, key: string, incidentRevision: number) {
    const correction = report.correctsId ? await this.readCorrected(report.correctsId) : null

    const links = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [report.content].filter((content) => content.type === "attachment"),
      shared: [correction?.corrected?.content].filter((content) => content?.type === "attachment"),
    })

    if (links instanceof ApplicationError) {
      return links
    }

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
        new IncidentRepository(this.c).requireRevision(report.incidentId, incidentRevision),
        ...links,
      ],
    })
  }

  /** 一覧で読んだ行から記録を組み立てる。 */
  private fromRecord(record: Row) {
    return IncidentReportEntity.from(
      new IncidentReportChange({
        id: record.id,
        expected_revision: 0,
        incident_id: record.incident_id,
        kind: record.kind,
        recipient: record.recipient,
        sent_at: record.sent_at,
        content: record.content,
        note: record.note,
        corrects_id: record.corrects_id,
      }),
    )
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = incidentReportRecordSchema.parse(JSON.parse(stored.snapshot_json))

    return IncidentReportEntity.from(new IncidentReportChange(row))
  }
}
