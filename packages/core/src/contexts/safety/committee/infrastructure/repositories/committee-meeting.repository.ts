import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { committeeMeetingRevisions as meetings } from "@open-base/core/database/schema/safety/committee"
import type { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: meetings, target: "committee_meeting" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const sha256 = z.string().regex(/^[0-9a-f]{64}$/u, "sha256")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  committee_id: id,
  held_on: date,
  recorded_on: date,
  attendee_employee_ids: z
    .array(id)
    .min(1)
    .max(100)
    .refine((values) => new Set(values).size === values.length, "duplicate"),
  opinions_and_measures: text(10000),
  important_matters: text(10000).nullable(),
  minutes: z.strictObject({ attachment_id: id, sha256 }).nullable(),
  notice: z
    .strictObject({
      informed_on: date,
      method: z.enum(["posting", "document", "electronic"]),
    })
    .nullable(),
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})

type CommitteeMeetingRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 委員会の開催と議事の記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class CommitteeMeetingRepository {
  constructor(private readonly c: Context) {}

  /** 開催の記録の最新の版か、一つの記録のすべての版を一覧する。委員会で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      committeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const committeeId = query.committeeId
    const page = omitKeys(query, ["committeeId"])

    return this.c.var.revisions.read<CommitteeMeetingRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          committeeId === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.committee_id') = ${committeeId}`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(meetings, { id, key, compare: "latest" }))
      .replay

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
          sql`SELECT revision, snapshot_json FROM ${meetings}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? { meeting: parse(row), revision: row.revision } : null
  }

  save(meeting: CommitteeMeetingEntity, key: string) {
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

    return this.c.var.revisions.save(storage, { command, key })
  }
}
