import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { recognitionCatalogRevisions } from "@open-base/core/database/schema/people/recognition"
import { RecognitionChangeValue } from "@open-base/core/people/recognition/domain/values/recognition-change.value"
import { RecognitionEntity } from "@open-base/core/people/recognition/domain/entities/recognition.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: recognitionCatalogRevisions, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  recipient_id: z.string(),
  points: z.number(),
  message: z.string(),
  status: z.enum(["given", "cancelled"]),
  reason: z.string().optional(),
  sender_id: z.string(),
  month: z.string(),
})

/** 称賛の版を保存する。 */
export class RecognitionRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json,'$.message')),lower(${search}))>0`,
        scope: sql`(json_extract(snapshot_json,'$.sender_id')=${this.c.var.revisions.employeeId} OR json_extract(snapshot_json,'$.recipient_id')=${this.c.var.revisions.employeeId})`,
      },
      query,
    )
  }

  /** 保存時の上限と同じ協定世界時の月で、本人が贈れる残りを求める。 */
  async allowance() {
    const month = this.c.var.revisions.access.now.toISOString().slice(0, 7)

    const rows = await this.c.env.DB.batch<{ used: number }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT coalesce(sum(json_extract(s.snapshot_json,'$.points')),0) AS used FROM ${recognitionCatalogRevisions} s
      WHERE json_extract(s.snapshot_json,'$.sender_id')=${this.c.var.revisions.employeeId}
      AND json_extract(s.snapshot_json,'$.month')=${month}
      AND s.revision=1 AND NOT EXISTS(SELECT 1 FROM ${recognitionCatalogRevisions} r WHERE r.record_id=s.record_id AND r.revision>1)`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const used = z.number().int().min(0).max(100).parse(rows[0]?.results[0]?.used)

    return { month, time_zone: "UTC", used, remaining: 100 - used }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(recognitionCatalogRevisions, {
      id: id,
      key,
      compare: "first",
      owner: sql`json_extract(${recognitionCatalogRevisions.snapshotJson},'$.sender_id')=${this.c.var.revisions.employeeId}`,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      original: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(entity: RecognitionEntity, key: string) {
    if (entity.senderId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_sender")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(entity), key })
  }

  /** 送った人の称賛を全ての版ごと消す。他の人の称賛は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${recognitionCatalogRevisions.snapshotJson},'$.sender_id')=${this.c.var.revisions.employeeId}`,
    })
  }

  private toRow(entity: RecognitionEntity): z.infer<typeof rowSchema> {
    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      recipient_id: entity.version.recipient_id,
      points: entity.version.points,
      message: entity.version.message,
      status: entity.version.status,
      sender_id: entity.senderId,
      month: entity.month,
      reason: entity.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    return new RecognitionEntity({
      version: new RecognitionChangeValue({
        id: stored.id,
        expected_revision: stored.expected_revision,
        recipient_id: stored.recipient_id,
        points: stored.points,
        message: stored.message,
        status: stored.status,
        reason: stored.reason,
      }),
      senderId: stored.sender_id,
      month: stored.month,
    })
  }
}
