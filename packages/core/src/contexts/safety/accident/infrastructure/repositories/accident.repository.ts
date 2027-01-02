import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { accidentRevisions as accidents } from "@open-base/core/database/schema/safety/accident"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: accidents, target: "accident" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  occurred_at: z.string(),
  place: z.string(),
  circumstances: z.string(),
  outcome: z.enum(["death", "absence", "no_absence"]),
  absence_days: z.number().nullable(),
  document: z.strictObject({ attachment_id: z.string(), sha256: z.string() }).nullable(),
  recorded_on: z.string(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

/** 労働災害の記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class AccidentRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。従業員で絞れる。状況の文では検索しない。 */
  async list(
    query: Readonly<{
      id?: string
      employeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const page = omitKeys(query, ["employeeId"])

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          query.employeeId === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.employee_id') = ${query.employeeId}`,
      },
      page,
    )

    return rows.map((row) => {
      const accident = AccidentEntity.from(
        new AccidentChangeValue({
          id: row.id,
          expected_revision: row.revision - 1,
          employee_id: row.employee_id,
          occurred_at: row.occurred_at,
          place: row.place,
          circumstances: row.circumstances,
          outcome: row.outcome,
          absence_days: row.absence_days,
          document: row.document,
          recorded_on: row.recorded_on,
          status: row.status,
          reason: row.reason,
        }),
      )

      return {
        ...row,
        /** 記録した結果と日数から示す、報告の出し方の目安。出すかは事業者が決める。 */
        report_due: accident.reportDue,
      }
    })
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(accidents, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? this.restore(replay.snapshot_json) : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const state = (await this.readStates([id]))[0]

    return state ?? null
  }

  /** 指した記録の最新の版。無い記録は返さない。 */
  async readStates(ids: readonly string[]) {
    const rows = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.snapshot_json AS snapshot_json
          FROM ${accidents} current
          WHERE current.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
            AND current.revision = (SELECT max(latest.revision) FROM ${accidents} latest
              WHERE latest.record_id = current.record_id)`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (rows?.results ?? []).map((row) => this.restore(row.snapshot_json))
  }

  /** 版を足し、前の版に無い原本を、記録する本人の添付として確かめて同じバッチで紐付ける。 */
  async save(accident: AccidentEntity, key: string) {
    const previous = await this.c.var.revisions.snapshot(
      accidents,
      { id: accident.id, revision: accident.baseRevision },
      (stored) => this.restore(JSON.stringify(stored)),
    )

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [accident.document],
      kept: [previous?.document],
    })

    if (references instanceof ApplicationError) {
      return references
    }

    const command = {
      id: accident.id,
      expected_revision: accident.baseRevision,
      employee_id: accident.employeeId,
      occurred_at: accident.occurredAt,
      place: accident.place,
      circumstances: accident.circumstances,
      outcome: accident.outcome,
      absence_days: accident.absenceDays,
      document: accident.document,
      recorded_on: accident.recordedOn,
      status: accident.status,
      reason: accident.reason,
    }

    return this.c.var.revisions.save(storage, { command, key, references })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return AccidentEntity.from(new AccidentChangeValue(rowSchema.parse(JSON.parse(snapshotJson))))
  }
}
