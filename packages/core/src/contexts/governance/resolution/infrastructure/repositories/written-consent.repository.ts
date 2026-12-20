import { asc, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionWrittenConsents as consents } from "@open-base/core/database/schema/governance/resolution/resolutions"
import { writtenConsentCommandSchema } from "@open-base/core/governance/resolution/domain/resolution-command"
import type { WrittenConsentEntity } from "@open-base/core/governance/resolution/domain/entities/written-consent.entity"
import type { StoredWrittenConsent } from "@open-base/core/governance/resolution/domain/values/written-resolution-state.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: consents, target: "resolution_consent" }
const parse = (row: { snapshot_json: string }) =>
  writtenConsentCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一つの提案の意思表示の上限。対象者と監査役の数を超えない。 */
const LIMIT = 1200

export class WrittenConsentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 一つの提案の意思表示を、記録した順に、記録した人と時刻とともに返す。`disclose` が真なら、読んだ識別子を監査に残す。
   */
  async readFor(writtenResolutionId: string, disclose = false) {
    const [result] = await this.c.db.batch<{
      record_id: string
      snapshot_json: string
      actor_account_id: string
      recorded_at: string
    }>([
      toD1Statement(
        this.c.db,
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
      ...this.c.guards,
    ])
    const rows = result?.results ?? []
    if (disclose)
      await this.c.disclose(
        storage.target,
        rows.map((row) => ({ id: row.record_id, revision: 1 })),
      )
    return rows.map(
      (row): StoredWrittenConsent & { actor_account_id: string; recorded_at: string } => {
        const { expected_revision: _, ...consent } = parse(row)
        return { ...consent, actor_account_id: row.actor_account_id, recorded_at: row.recorded_at }
      },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, consents, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(consent: WrittenConsentEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: consent.snapshot, key })
  }
}
