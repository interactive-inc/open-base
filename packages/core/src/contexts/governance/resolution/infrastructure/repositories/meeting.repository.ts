import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionMeetingRevisions as meetings } from "@open-base/core/database/schema/governance/resolution"
import { z } from "zod"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: meetings, target: "resolution_meeting" }
const methodSchema = z.enum(["in_person", "online", "phone", "proxy", "other"])

/** 保存した会議の版のJSONの形。内容の規則は `MeetingChangeValue` が確かめる。 */
const rowSchema = z.strictObject({
  frozen: z.strictObject({
    audit_board_size: z.number().int().positive().optional(),
    officers: z.array(
      z.strictObject({
        attendee_id: z.string(),
        officer_id: z.string(),
        officer_revision: z.number(),
        kind: z.enum(["director", "auditor", "accounting_advisor"]),
        holder_type: z.enum(["person", "corporation"]),
        person_id: z.string().nullable(),
        employee_id: z.string().nullable(),
        outside: z.boolean(),
        starts_on: z.string(),
        ended_on: z.string().nullable(),
        representative: z
          .strictObject({ officer_id: z.string(), officer_revision: z.number() })
          .nullable(),
        organization_revision: z.number(),
      }),
    ),
    shareholders: z.array(
      z.strictObject({
        attendee_id: z.string(),
        shareholder_id: z.string(),
        shareholder_revision: z.number(),
      }),
    ),
  }),
  id: z.string(),
  expected_revision: z.number(),
  body: z.enum(["shareholders", "board", "audit_board"]),
  title: z.string(),
  held_on: z.string(),
  opened_at: z.string(),
  closed_at: z.string().nullable(),
  place: z.string().nullable(),
  online_method: z.string().nullable(),
  chair_attendee_id: z.string().nullable(),
  attendees: z.array(
    z.discriminatedUnion("kind", [
      z.strictObject({
        id: z.string(),
        kind: z.literal("director"),
        officer_id: z.string(),
        method: methodSchema,
      }),
      z.strictObject({
        id: z.string(),
        kind: z.literal("auditor"),
        officer_id: z.string(),
        method: methodSchema,
      }),
      z.strictObject({
        id: z.string(),
        kind: z.literal("accounting_advisor"),
        officer_id: z.string(),
        member_name: z.string().nullable(),
        method: methodSchema,
      }),
      z.strictObject({
        id: z.string(),
        kind: z.literal("shareholder"),
        shareholder_id: z.string(),
        method: methodSchema,
        proxy_name: z.string().nullable(),
      }),
      z.strictObject({
        id: z.string(),
        kind: z.literal("other"),
        name: z.string(),
        capacity: z.string(),
        method: methodSchema,
      }),
    ]),
  ),
  agenda: z.array(
    z.strictObject({
      id: z.string(),
      number: z.number(),
      title: z.string(),
      kind: z.enum(["resolution", "report"]),
      proposer: z.string().nullable(),
    }),
  ),
  status: z.enum(["scheduled", "held", "cancelled"]),
  reason: z.string(),
})

export class MeetingRepository {
  constructor(private readonly c: Context) {}

  /**
   * 会議の最新の版か、一つの会議のすべての版を、記録した人と時刻とともに返す。会議体と状態で絞る。読んだ識別子と版を
   * 監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      body?: MeetingChangeValue["body"]
      status?: MeetingChangeValue["status"]
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const page = omitKeys(query, ["body", "status"])

    const filters: SQL[] = [
      ...(query.body === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.body') = ${query.body}`]),
      ...(query.status === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`]),
    ]

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  /** 一つの会議のすべての版を新しい順に、利用者に返す記録と会議の版の組で返す。読んだ版を監査に残す。 */
  async history(id: string) {
    const rows = await this.list({ id, history: true, offset: 0, limit: Number.MAX_SAFE_INTEGER })

    return rows.map((row) => {
      const stored = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      return {
        record: row,
        meeting: this.restore({ ...stored, expected_revision: row.revision - 1 }),
      }
    })
  }

  /** 会議の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(id: string): Promise<MeetingEntity | null> {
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
  async readRevision(id: string, revision: number): Promise<MeetingEntity | null> {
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

    return row ? this.parse(row) : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(meetings, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  save(meeting: MeetingEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(meeting), key })
  }

  private toRow(meeting: MeetingEntity): z.infer<typeof rowSchema> {
    return {
      frozen: {
        officers: meeting.frozen.officers,
        shareholders: meeting.frozen.shareholders,
        ...(meeting.frozen.audit_board_size === undefined
          ? {}
          : { audit_board_size: meeting.frozen.audit_board_size }),
      },
      id: meeting.version.id,
      expected_revision: meeting.version.expected_revision,
      body: meeting.version.body,
      title: meeting.version.title,
      held_on: meeting.version.held_on,
      opened_at: meeting.version.opened_at,
      closed_at: meeting.version.closed_at,
      place: meeting.version.place,
      online_method: meeting.version.online_method,
      chair_attendee_id: meeting.version.chair_attendee_id,
      attendees: meeting.version.attendees,
      agenda: meeting.version.agenda,
      status: meeting.version.status,
      reason: meeting.version.reason,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    return new MeetingEntity({
      version: new MeetingChangeValue(omitKeys(row, ["frozen"])),
      frozen: new FrozenReferencesValue(row.frozen),
    })
  }
}
