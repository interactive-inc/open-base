import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sql } from "drizzle-orm"
import { committeeMeetingRevisions as meetings } from "@open-base/core/database/schema/safety/committee/committees"
import {
  CommitteeChangeValue,
  type CommitteeMeeting,
} from "@open-base/core/safety/committee/domain/values/committee-change.value"
import type { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: meetings, target: "committee_meeting" }
const parse = (row: { snapshot_json: string }) =>
  CommitteeChangeValue.committeeMeetingSchema.parse(JSON.parse(row.snapshot_json))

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
    return this.c.var.revisions.read<CommitteeMeeting>(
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

  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${meetings.revision}) FROM ${meetings}
        WHERE ${meetings.recordId} = ${id}) = ${revision}`,
    )
  }

  save(meeting: CommitteeMeetingEntity, key: string, references: readonly D1PreparedStatement[]) {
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
}
