import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { accidentReportRevisions as reports } from "@open-base/core/database/schema/safety/accident"
import { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import { AccidentReportChangeValue } from "@open-base/core/safety/accident/domain/values/accident-report-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: reports, target: "accident_report" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  kind: z.enum(["without_delay", "quarterly"]),
  accident_ids: z.array(z.string()),
  quarter: z
    .strictObject({
      year: z.number(),
      quarter: z.number(),
    })
    .nullable(),
  submitted_on: z.string(),
  reference: z.string(),
  document: z.strictObject({ attachment_id: z.string(), sha256: z.string() }).nullable(),
  recorded_on: z.string(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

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
    const page = omitKeys(query, ["accidentId"])

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          query.accidentId === undefined
            ? undefined
            : sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.accident_ids')
                WHERE value = ${query.accidentId})`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(reports, { id, key, compare: "latest" })).replay

    return {
      replay: replay ? this.restore(replay.snapshot_json) : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${reports}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? this.restore(row.snapshot_json) : null
  }

  /** 版を足し、前の版に無い原本を、記録する本人の添付として確かめて同じバッチで紐付ける。 */
  async save(report: AccidentReportEntity, key: string) {
    const previous = await this.c.var.revisions.snapshot(
      reports,
      { id: report.id, revision: report.baseRevision },
      (stored) => this.restore(JSON.stringify(stored)),
    )

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [report.document],
      kept: [previous?.document],
    })

    if (references instanceof ApplicationError) {
      return references
    }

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

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return AccidentReportEntity.from(
      new AccidentReportChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
