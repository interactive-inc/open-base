import {
  storedMeetingRules,
  type StoredMeetingCommand,
} from "@open-base/core/governance/resolution/lib/stored-meeting-rules"
import { type MeetingBody } from "@open-base/core/governance/resolution/lib/meeting-body-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionMeetingRevisions as meetings } from "@open-base/core/database/schema/governance/resolution/resolutions"
import type {
  MeetingEntity,
  MeetingVersion,
} from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: meetings, target: "resolution_meeting" }
const parse = (row: { snapshot_json: string }) =>
  storedMeetingRules.schema.parse(JSON.parse(row.snapshot_json))

export class MeetingRepository {
  constructor(private readonly c: Context) {}

  /**
   * 会議の最新の版か、一つの会議のすべての版を、記録した人と時刻とともに返す。会議体と状態で絞る。読んだ識別子と版を
   * 監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      body?: MeetingBody
      status?: StoredMeetingCommand["status"]
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const body = query.body
    const status = query.status
    const page = omitKeys(query, ["body", "status"])
    const filters: SQL[] = [
      ...(body === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.body') = ${body}`]),
      ...(status === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.status') = ${status}`]),
    ]
    return this.c.var.revisions.read<StoredMeetingCommand>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  /** 会議の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(id: string): Promise<MeetingVersion | null> {
    return this.read(
      new QueryBuilder()
        .select({ revision: meetings.revision, snapshot_json: meetings.snapshotJson })
        .from(meetings)
        .where(eq(meetings.recordId, id))
        .orderBy(desc(meetings.revision))
        .limit(1),
    )
  }

  /** 会議のある版。記録が無ければ null。 */
  async readRevision(id: string, revision: number): Promise<MeetingVersion | null> {
    return this.read(
      new QueryBuilder()
        .select({ revision: meetings.revision, snapshot_json: meetings.snapshotJson })
        .from(meetings)
        .where(and(eq(meetings.recordId, id), eq(meetings.revision, revision))),
    )
  }

  private async read(query: Parameters<typeof toD1Statement>[1]) {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(this.c.env.DB, query),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(meetings, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? { revision: current.revision, snapshot: parse(current) } : null,
    }
  }

  save(meeting: MeetingEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      frozen: meeting.frozen,
      id: meeting.id,
      expected_revision: meeting.baseRevision,
      body: meeting.body,
      title: meeting.title,
      held_on: meeting.heldOn,
      opened_at: meeting.openedAt,
      closed_at: meeting.closedAt,
      place: meeting.place,
      online_method: meeting.onlineMethod,
      chair_attendee_id: meeting.chairAttendeeId,
      attendees: meeting.attendees,
      agenda: meeting.agenda,
      status: meeting.status,
      reason: meeting.reason,
    }
    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }
}
