import {
  MeetingResolutionValue,
  type StoredMeetingResolutionCommand,
} from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionItemRevisions as items } from "@open-base/core/database/schema/governance/resolution/resolutions"
import type {
  MeetingResolutionEntity,
  MeetingResolutionVersion,
} from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: items, target: "resolution_item" }
const storedSchema = MeetingResolutionValue.storedMeetingResolutionSchema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した議題の識別子を除く。 */
const parse = (row: { snapshot_json: string }): StoredMeetingResolutionCommand => {
  const stored = omitKeys(storedSchema.parse(JSON.parse(row.snapshot_json)), ["id"])
  return stored
}

/** 一つの会議の決議の版の上限。議題は100まで。 */
const LIMIT = 1000

export class MeetingResolutionRepository {
  constructor(private readonly c: Context) {}

  /** 一つの会議のすべての決議の版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(meetingId: string) {
    return this.c.var.revisions.read<StoredMeetingResolutionCommand & { id: string }>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.meeting_id') = ${meetingId}`,
      },
      { history: true, offset: 0, limit: LIMIT },
    )
  }

  /** 一つの会議の議題ごとの最新の決議の版。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatestFor(meetingId: string): Promise<MeetingResolutionVersion[]> {
    const latest = alias(items, "latest")
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: items.revision, snapshot_json: items.snapshotJson })
            .from(items)
            .where(
              and(
                sql`json_extract(${items.snapshotJson}, '$.meeting_id') = ${meetingId}`,
                eq(
                  items.revision,
                  new QueryBuilder()
                    .select({ revision: sql<number>`max(${latest.revision})` })
                    .from(latest)
                    .where(eq(latest.recordId, items.recordId)),
                ),
              ),
            )
            .orderBy(items.recordId)
            .limit(LIMIT),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results ?? []).map((row) => ({ revision: row.revision, snapshot: parse(row) }))
  }

  async load(agendaItemId: string, key: string) {
    const loaded = await this.c.var.revisions.load(items, {
      id: agendaItemId,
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

  save(resolution: MeetingResolutionEntity, key: string) {
    const command = {
      id: resolution.agendaItemId,
      meeting_revision: resolution.meetingRevision,
      agenda_item_id: resolution.agendaItemId,
      meeting_id: resolution.meetingId,
      expected_revision: resolution.baseRevision,
      result: resolution.result,
      votes: resolution.votes,
      special_interest_attendee_ids: resolution.specialInterestAttendeeIds,
      summary: resolution.summary,
      reason: resolution.reason,
    }
    return this.c.var.revisions.save(storage, { command, key })
  }
}
