import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionMinutesRevisions as minutes } from "@open-base/core/database/schema/governance/resolution"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: minutes, target: "resolution_minutes" }
/** 保存した議事録の版のJSONの形。記録の識別子は会議の識別子。 */
const rowSchema = z.strictObject({
  id: z.string(),
  meeting_revision: z.number().int().min(1),
  resolution_revisions: z.array(
    z.strictObject({ agenda_item_id: z.uuid().lowercase(), revision: z.number().int().min(1) }),
  ),
  corrects_revision: z.number().int().min(1).nullable(),
  meeting_id: z.string(),
  expected_revision: z.number(),
  status: z.enum(["draft", "confirmed"]),
  form: z.enum(["paper", "electronic"]),
  proceedings: z.string(),
  statements: z.string().nullable(),
  author_attendee_id: z.string().nullable(),
  notes: z.string().nullable(),
  original: z.strictObject({ attachment_id: z.string(), sha256: z.string() }).nullable(),
  correction_reason: z.string().nullable(),
})

export class MinutesRepository {
  constructor(private readonly c: Context) {}

  /** 一つの会議の議事録のすべての版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(meetingId: string) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      { ...storage, predicate: () => sql`0` },
      { id: meetingId, history: true, offset: 0, limit: Number.MAX_SAFE_INTEGER },
    )
  }

  /** 議事録の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(meetingId: string): Promise<MinutesEntity | null> {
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

    return row ? this.parse(row) : null
  }

  async load(meetingId: string, key: string) {
    const loaded = await this.c.var.revisions.load(minutes, {
      id: meetingId,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  /** 版を足し、前の版に無い原本を、記録する本人の添付として確かめて同じバッチで紐付ける。 */
  async save(record: MinutesEntity, key: string) {
    const previous = await this.c.var.revisions.snapshot(
      minutes,
      { id: record.id, revision: record.version.expected_revision },
      (stored) => this.restore(stored),
    )

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [record.version.original],
      kept: [previous?.version.original],
    })

    if (references instanceof ApplicationError) {
      return references
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(record), key, references })
  }

  private toRow(record: MinutesEntity): z.infer<typeof rowSchema> {
    return {
      id: record.id,
      meeting_revision: record.meetingRevision,
      resolution_revisions: record.resolutionRevisions,
      corrects_revision: record.correctsRevision,
      meeting_id: record.version.meeting_id,
      expected_revision: record.version.expected_revision,
      status: record.version.status,
      form: record.version.form,
      proceedings: record.version.proceedings,
      statements: record.version.statements,
      author_attendee_id: record.version.author_attendee_id,
      notes: record.version.notes,
      original: record.version.original,
      correction_reason: record.version.correction_reason,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    return new MinutesEntity({
      version: new MinutesChangeValue(
        omitKeys(row, ["id", "meeting_revision", "resolution_revisions", "corrects_revision"]),
      ),
      meetingRevision: row.meeting_revision,
      resolutionRevisions: row.resolution_revisions,
      correctsRevision: row.corrects_revision,
    })
  }
}
