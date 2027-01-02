import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionItemRevisions as items } from "@open-base/core/database/schema/governance/resolution"
import { MeetingResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: items, target: "resolution_item" }
/** 保存した決議の版のJSONの形。記録の識別子は議題の識別子。 */
const rowSchema = z.strictObject({
  id: z.string(),
  meeting_revision: z.number().int().min(1),
  agenda_item_id: z.string(),
  meeting_id: z.string(),
  expected_revision: z.number(),
  result: z.enum(["adopted", "rejected", "withdrawn", "reported"]),
  votes: z.strictObject({ for: z.number(), against: z.number(), abstained: z.number() }).nullable(),
  special_interest_attendee_ids: z.array(z.string()),
  summary: z.string().nullable(),
  reason: z.string(),
})

/** 一つの会議の決議の版の上限。議題は100まで。 */
const LIMIT = 1000

export class MeetingResolutionRepository {
  constructor(private readonly c: Context) {}

  /** 一つの会議のすべての決議の版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(meetingId: string) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.meeting_id') = ${meetingId}`,
      },
      { history: true, offset: 0, limit: Number.MAX_SAFE_INTEGER },
    )
  }

  /** 一つの会議の議題ごとの最新の決議の版。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatestFor(meetingId: string): Promise<MeetingResolutionEntity[]> {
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

    return (result?.results ?? []).map((row) => this.parse(row))
  }

  async load(agendaItemId: string, key: string) {
    const loaded = await this.c.var.revisions.load(items, {
      id: agendaItemId,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  save(resolution: MeetingResolutionEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(resolution), key })
  }

  private toRow(resolution: MeetingResolutionEntity): z.infer<typeof rowSchema> {
    return {
      id: resolution.id,
      meeting_revision: resolution.meetingRevision,
      agenda_item_id: resolution.version.agenda_item_id,
      meeting_id: resolution.version.meeting_id,
      expected_revision: resolution.version.expected_revision,
      result: resolution.version.result,
      votes: resolution.version.votes,
      special_interest_attendee_ids: resolution.version.special_interest_attendee_ids,
      summary: resolution.version.summary,
      reason: resolution.version.reason,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    return new MeetingResolutionEntity({
      version: new MeetingResolutionValue(omitKeys(row, ["id", "meeting_revision"])),
      meetingRevision: row.meeting_revision,
    })
  }
}
