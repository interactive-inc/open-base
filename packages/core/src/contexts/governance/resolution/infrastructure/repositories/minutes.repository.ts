import {
  MinutesChangeValue,
  type StoredMinutesCommand,
} from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionMinutesRevisions as minutes } from "@open-base/core/database/schema/governance/resolution/resolutions"
import type {
  MinutesEntity,
  MinutesVersion,
} from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: minutes, target: "resolution_minutes" }
const storedSchema = MinutesChangeValue.storedMinutesSchema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した会議の識別子を除く。 */
const parse = (row: { snapshot_json: string }): StoredMinutesCommand => {
  const stored = omitKeys(storedSchema.parse(JSON.parse(row.snapshot_json)), ["id"])
  return stored
}

export class MinutesRepository {
  constructor(private readonly c: Context) {}

  /** 一つの会議の議事録のすべての版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(meetingId: string) {
    return this.c.var.revisions.read<StoredMinutesCommand & { id: string }>(
      { ...storage, predicate: () => sql`0` },
      { id: meetingId, history: true, offset: 0, limit: 100 },
    )
  }

  /** 議事録の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(meetingId: string): Promise<MinutesVersion | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: minutes.revision, snapshot_json: minutes.snapshotJson })
            .from(minutes)
            .where(eq(minutes.recordId, meetingId))
            .orderBy(desc(minutes.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  async load(meetingId: string, key: string) {
    const loaded = await this.c.var.revisions.load(minutes, {
      id: meetingId,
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

  save(record: MinutesEntity, key: string) {
    const command = {
      id: record.meetingId,
      meeting_revision: record.meetingRevision,
      resolution_revisions: record.resolutionRevisions,
      corrects_revision: record.correctsRevision,
      meeting_id: record.meetingId,
      expected_revision: record.baseRevision,
      status: record.status,
      form: record.form,
      proceedings: record.proceedings,
      statements: record.statements,
      author_attendee_id: record.authorAttendeeId,
      notes: record.notes,
      original: record.original,
      correction_reason: record.correctionReason,
    }
    return this.c.var.revisions.save(storage, { command, key })
  }
}
