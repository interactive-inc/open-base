import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { asc, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionWrittenConsents as consents } from "@open-base/core/database/schema/governance/resolution"
import type { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import type { StoredWrittenConsent } from "@open-base/core/governance/resolution/lib/written-resolution-state-rules"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: consents, target: "resolution_consent" }

/** 決議の省略への意思表示の行に保存する記録の形。保存済みの行を読むための約束。 */
const recordSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  expected_revision: z.literal(0),
  written_resolution_id: resolutionFieldsRules.id,
  proposal_revision: z.number().int().min(1).max(2147483647),
  target_id: resolutionFieldsRules.id,
  kind: z.enum(["consent", "objection"]),
  declared_at: resolutionFieldsRules.instant,
  form: z.enum(["paper", "electronic"]),
  document: resolutionFieldsRules.resolutionAttachmentSchema.nullable(),
  note: resolutionFieldsRules.text(1000).nullable(),
})

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 一つの提案の意思表示の上限。対象者と監査役の数を超えない。 */
const LIMIT = 1200

export class WrittenConsentRepository {
  constructor(private readonly c: Context) {}

  /**
   * 一つの提案の意思表示を、記録した順に、記録した人と時刻とともに返す。`disclose` が真なら、読んだ識別子を監査に残す。
   */
  async readFor(writtenResolutionId: string, disclose = false) {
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
              record_id: consents.recordId,
              snapshot_json: consents.snapshotJson,
              actor_account_id: consents.actorAccountId,
              recorded_at: consents.recordedAt,
            })
            .from(consents)
            .where(
              sql`json_extract(${consents.snapshotJson}, '$.written_resolution_id') = ${writtenResolutionId}`,
            )
            .orderBy(asc(sql`${consents}.rowid`))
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
      (row): StoredWrittenConsent & { actor_account_id: string; recorded_at: string } => {
        const consent = omitKeys(parse(row), ["expected_revision"])

        return { ...consent, actor_account_id: row.actor_account_id, recorded_at: row.recorded_at }
      },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(consents, {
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

  save(consent: WrittenConsentEntity, key: string) {
    const command = {
      id: consent.id,
      expected_revision: 0 as const,
      written_resolution_id: consent.writtenResolutionId,
      proposal_revision: consent.proposalRevision,
      target_id: consent.targetId,
      kind: consent.kind,
      declared_at: consent.declaredAt,
      form: consent.form,
      document: consent.document,
      note: consent.note,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
