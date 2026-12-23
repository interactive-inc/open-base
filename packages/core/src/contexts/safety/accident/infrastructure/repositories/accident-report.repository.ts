import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { accidentReportRevisions as reports } from "@open-base/core/database/schema/safety/accident"
import type { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: reports, target: "accident_report" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

const document = z.strictObject({
  attachment_id: id,
  sha256,
})

/** 保存した一つの版。 */
const recordSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    kind: z.enum(["without_delay", "quarterly"]),
    accident_ids: z
      .array(id)
      .min(1)
      .max(500)
      .refine((values) => new Set(values).size === values.length, "duplicate"),
    quarter: z
      .strictObject({
        year: z.number().int().min(1972).max(9999),
        quarter: z.number().int().min(1).max(4),
      })
      .nullable(),
    submitted_on: date,
    reference: text(200),
    document: document.nullable(),
    recorded_on: date,
    status: z.enum(["recorded", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => (value.kind === "quarterly") === (value.quarter !== null), {
    message: "quarter only for quarterly",
    path: ["quarter"],
  })
  .refine((value) => value.kind === "quarterly" || value.accident_ids.length === 1, {
    message: "one accident",
    path: ["accident_ids"],
  })

type AccidentReportRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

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

    return this.c.var.revisions.read<AccidentReportRecord>(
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

  save(report: AccidentReportEntity, key: string) {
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

    return this.c.var.revisions.save(storage, { command, key })
  }
}
