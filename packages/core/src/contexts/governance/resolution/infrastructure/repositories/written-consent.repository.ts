import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import { omitKeys } from "@open-base/core/lib/utils"
import { asc, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionWrittenConsents as consents } from "@open-base/core/database/schema/governance/resolution"
import { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import { WrittenConsentValue } from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: consents, target: "resolution_consent" }

/** 保存した意思表示の記録のJSONの形。内容の規則は `WrittenConsentValue` が確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  written_resolution_id: z.string(),
  proposal_revision: z.number(),
  target_id: z.string(),
  kind: z.enum(["consent", "objection"]),
  declared_at: z.string(),
  form: z.enum(["paper", "electronic"]),
  document: z.strictObject({ attachment_id: z.string(), sha256: z.string() }).nullable(),
  note: z.string().nullable(),
})

/** 一つの提案の意思表示の上限。対象者と監査役の数を超えない。 */
const LIMIT = 1200

export class WrittenConsentRepository {
  constructor(private readonly c: Context) {}

  /** 一つの提案の意思表示を、記録した順に返す。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readFor(writtenResolutionId: string) {
    return (await this.readRows(writtenResolutionId)).map((row) => this.parse(row))
  }

  /**
   * 一つの提案の意思表示を記録した順に、記録した人と時刻を付けて利用者に返す記録と、意思表示の組で返す。読んだ識別子を監査に残す。
   */
  async history(writtenResolutionId: string) {
    const rows = await this.readRows(writtenResolutionId)

    await this.c.var.revisions.access.disclose(
      storage.target,
      rows.map((row) => ({ id: row.record_id, revision: 1 })),
    )

    return rows.map((row) => {
      const consent = this.parse(row)

      return {
        record: {
          ...omitKeys(this.toRow(consent), ["expected_revision"]),
          actor_account_id: row.actor_account_id,
          recorded_at: row.recorded_at,
        },
        consent,
      }
    })
  }

  private async readRows(writtenResolutionId: string) {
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

    return result?.results ?? []
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(consents, {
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
   * 意思表示を足し、届いた書類を同じバッチで紐付ける。何人かの同意をまとめた一つの書類を、同じ提案の意思表示ごとに指せる。
   */
  async save(consent: WrittenConsentEntity, key: string) {
    const recorded = await this.readFor(consent.version.written_resolution_id)

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: [consent.version.document],
      shared: recorded.map((item) => item.version.document),
    })

    if (references instanceof ApplicationError) {
      return references
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(consent), key, references })
  }

  private toRow(consent: WrittenConsentEntity): z.infer<typeof rowSchema> {
    return {
      id: consent.version.id,
      expected_revision: consent.version.expected_revision,
      written_resolution_id: consent.version.written_resolution_id,
      proposal_revision: consent.version.proposal_revision,
      target_id: consent.version.target_id,
      kind: consent.version.kind,
      declared_at: consent.version.declared_at,
      form: consent.version.form,
      document: consent.version.document,
      note: consent.version.note,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(stored: unknown) {
    return new WrittenConsentEntity({ version: new WrittenConsentValue(rowSchema.parse(stored)) })
  }
}
