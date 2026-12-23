import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { asc, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionMinutesSignatures as signatures } from "@open-base/core/database/schema/governance/resolution"
import type { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import type { StoredMinutesSignature } from "@open-base/core/governance/resolution/lib/minutes-signatures-rules"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: signatures, target: "resolution_signature" }

/** 議事録の署名の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  expected_revision: z.literal(0),
  meeting_id: resolutionFieldsRules.id,
  minutes_revision: z.number().int().min(1).max(2147483647),
  attendee_id: resolutionFieldsRules.id,
  method: z.enum(["signature", "name_and_seal", "electronic_signature"]),
  verification: z.strictObject({
    attachment_id: resolutionFieldsRules.id,
    sha256: resolutionFieldsRules.sha256,
    outcome: z.enum(["verified", "failed"]),
    verifier: resolutionFieldsRules.text(200),
    verified_at: resolutionFieldsRules.instant,
  }),
  note: resolutionFieldsRules.text(1000).nullable(),
})

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 一つの会議の署名の記録の上限。 */
const LIMIT = 5000

export class MinutesSignatureRepository {
  constructor(private readonly c: Context) {}

  /**
   * 一つの会議の署名の記録を、記録した順に、記録した人と時刻とともに返す。同じ人の後の記録が前の記録に代わるため、順は
   * 保存した順にする。`disclose` が真なら、読んだ識別子を監査に残す。
   */
  async readFor(meetingId: string, disclose = false) {
    const result = (
      await this.c.env.DB.batch<{
        record_id: string
        snapshot_json: string
        actor_account_id: string
        recorded_at: string
      }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({
              record_id: signatures.recordId,
              snapshot_json: signatures.snapshotJson,
              actor_account_id: signatures.actorAccountId,
              recorded_at: signatures.recordedAt,
            })
            .from(signatures)
            .where(sql`json_extract(${signatures.snapshotJson}, '$.meeting_id') = ${meetingId}`)
            .orderBy(asc(sql`${signatures}.rowid`))
            .limit(LIMIT),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const rows = result?.results ?? []

    if (disclose) {
      await this.c.var.revisions.access.disclose(
        storage.target,
        rows.map((row) => ({ id: row.record_id, revision: 1 })),
      )
    }

    return rows.map(
      (row): StoredMinutesSignature & { actor_account_id: string; recorded_at: string } => {
        const signature = omitKeys(parse(row), ["expected_revision"])

        return {
          ...signature,
          actor_account_id: row.actor_account_id,
          recorded_at: row.recorded_at,
        }
      },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(signatures, {
      id,
      key,
      compare: "first",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(signature: MinutesSignatureEntity, key: string) {
    const command = {
      id: signature.id,
      expected_revision: 0 as const,
      meeting_id: signature.meetingId,
      minutes_revision: signature.minutesRevision,
      attendee_id: signature.attendeeId,
      method: signature.method,
      verification: signature.verification,
      note: signature.note,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
