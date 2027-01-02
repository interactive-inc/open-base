import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { committeeMeetingRevisions as meetings } from "@open-base/core/database/schema/safety/committee"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: meetings, target: "committee_meeting" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  committee_id: z.string(),
  held_on: z.string(),
  recorded_on: z.string(),
  attendee_employee_ids: z.array(z.string()),
  opinions_and_measures: z.string(),
  important_matters: z.string().nullable(),
  minutes: z.strictObject({ attachment_id: z.string(), sha256: z.string() }).nullable(),
  notice: z
    .strictObject({
      informed_on: z.string(),
      method: z.enum(["posting", "document", "electronic"]),
    })
    .nullable(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

/** 委員会の開催と議事の記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class CommitteeMeetingRepository {
  constructor(private readonly c: Context) {}

  /** 開催の記録の最新の版か、一つの記録のすべての版を一覧する。委員会で絞れる。本文では検索しない。 */
  async list(
    query: Readonly<{
      id?: string
      committeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const page = omitKeys(query, ["committeeId"])

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          query.committeeId === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.committee_id') = ${query.committeeId}`,
      },
      page,
    )

    return rows.map((row) => {
      const meeting = CommitteeMeetingEntity.from(
        new CommitteeMeetingChangeValue({
          id: row.id,
          expected_revision: row.revision - 1,
          committee_id: row.committee_id,
          held_on: row.held_on,
          recorded_on: row.recorded_on,
          attendee_employee_ids: row.attendee_employee_ids,
          opinions_and_measures: row.opinions_and_measures,
          important_matters: row.important_matters,
          minutes: row.minutes,
          notice: row.notice,
          status: row.status,
          reason: row.reason,
        }),
      )

      return {
        ...row,
        /** 議事の記録を保存する最後の日。 */
        retain_until: meeting.retainUntil,
      }
    })
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(meetings, { id, key, compare: "latest" }))
      .replay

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
          sql`SELECT snapshot_json FROM ${meetings}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? this.restore(row.snapshot_json) : null
  }

  /** 版を足し、前の版に無い議事録の原本を、記録する本人の添付として確かめて同じバッチで紐付ける。 */
  async save(meeting: CommitteeMeetingEntity, key: string) {
    const previous = await this.c.var.revisions.snapshot(
      meetings,
      { id: meeting.id, revision: meeting.baseRevision },
      (stored) => this.restore(JSON.stringify(stored)),
    )

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [meeting.minutes],
      kept: [previous?.minutes],
    })

    if (references instanceof ApplicationError) {
      return references
    }

    const command = {
      id: meeting.id,
      expected_revision: meeting.baseRevision,
      committee_id: meeting.committeeId,
      held_on: meeting.heldOn,
      recorded_on: meeting.recordedOn,
      attendee_employee_ids: meeting.attendeeEmployeeIds,
      opinions_and_measures: meeting.opinionsAndMeasures,
      important_matters: meeting.importantMatters,
      minutes: meeting.minutes,
      notice: meeting.notice,
      status: meeting.status,
      reason: meeting.reason,
    }

    return this.c.var.revisions.save(storage, { command, key, references })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return CommitteeMeetingEntity.from(
      new CommitteeMeetingChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
