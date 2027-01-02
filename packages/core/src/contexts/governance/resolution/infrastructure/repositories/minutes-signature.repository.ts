import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { asc, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionMinutesSignatures as signatures } from "@open-base/core/database/schema/governance/resolution"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import { MinutesSignatureValue } from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: signatures, target: "resolution_signature" }

/** 保存した署名の記録のJSONの形。内容の規則は `MinutesSignatureValue` が確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  meeting_id: z.string(),
  minutes_revision: z.number(),
  attendee_id: z.string(),
  method: z.enum(["signature", "name_and_seal", "electronic_signature"]),
  verification: z.strictObject({
    attachment_id: z.string(),
    sha256: z.string(),
    outcome: z.enum(["verified", "failed"]),
    verifier: z.string(),
    verified_at: z.string(),
  }),
  note: z.string().nullable(),
})

export class MinutesSignatureRepository {
  constructor(private readonly c: Context) {}

  /** 一つの会議の署名を、記録した順に返す。同じ人の後の記録が前の記録に代わるため、順は保存した順にする。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readFor(meetingId: string) {
    return (await this.readRows(meetingId)).map((row) => this.parse(row))
  }

  /**
   * 一つの会議の署名を記録した順に、記録した人と時刻を付けて利用者に返す記録と、署名の組で返す。読んだ識別子を監査に残す。
   */
  async history(meetingId: string) {
    const rows = await this.readRows(meetingId)

    await this.c.var.revisions.access.disclose(
      storage.target,
      rows.map((row) => ({ id: row.record_id, revision: 1 })),
    )

    return rows.map((row) => {
      const signature = this.parse(row)

      return {
        record: {
          ...omitKeys(this.toRow(signature), ["expected_revision"]),
          sequence: row.sequence,
          actor_account_id: row.actor_account_id,
          recorded_at: row.recorded_at,
        },
        signature,
      }
    })
  }

  private async readRows(meetingId: string) {
    const result = (
      await this.c.env.DB.batch<{
        sequence: number
        record_id: string
        snapshot_json: string
        actor_account_id: string
        recorded_at: string
      }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({
              sequence: signatures.sequence,
              record_id: signatures.recordId,
              snapshot_json: signatures.snapshotJson,
              actor_account_id: signatures.actorAccountId,
              recorded_at: signatures.recordedAt,
            })
            .from(signatures)
            .where(sql`json_extract(${signatures.snapshotJson}, '$.meeting_id') = ${meetingId}`)
            .orderBy(asc(signatures.sequence)),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results ?? []
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(signatures, {
      id,
      key,
      compare: "first",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      existing: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  /**
   * 署名を足し、検証した書類を同じバッチで紐付ける。全員が署名した一つの書類を、同じ会議の署名ごとに指せる。
   */
  async save(signature: MinutesSignatureEntity, key: string) {
    const recorded = await this.readFor(signature.version.meeting_id)

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [signature.version.verification],
      shared: recorded.map((item) => item.version.verification),
    })

    if (references instanceof ApplicationError) {
      return references
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(signature), key, references })
  }

  private toRow(signature: MinutesSignatureEntity): z.infer<typeof rowSchema> {
    return {
      id: signature.version.id,
      expected_revision: signature.version.expected_revision,
      meeting_id: signature.version.meeting_id,
      minutes_revision: signature.version.minutes_revision,
      attendee_id: signature.version.attendee_id,
      method: signature.version.method,
      verification: signature.version.verification,
      note: signature.version.note,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    return new MinutesSignatureEntity({
      version: new MinutesSignatureValue(rowSchema.parse(stored)),
    })
  }
}
