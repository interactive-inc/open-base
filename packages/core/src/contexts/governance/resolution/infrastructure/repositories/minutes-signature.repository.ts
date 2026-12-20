import { asc, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionMinutesSignatures as signatures } from "@open-base/core/database/schema/governance/resolution/resolutions"
import { minutesSignatureCommandSchema } from "@open-base/core/governance/resolution/domain/resolution-command"
import type { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import type { StoredMinutesSignature } from "@open-base/core/governance/resolution/domain/values/minutes-signatures.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: signatures, target: "resolution_signature" }
const parse = (row: { snapshot_json: string }) =>
  minutesSignatureCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一つの会議の署名の記録の上限。 */
const LIMIT = 5000

export class MinutesSignatureRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 一つの会議の署名の記録を、記録した順に、記録した人と時刻とともに返す。同じ人の後の記録が前の記録に代わるため、順は
   * 保存した順にする。`disclose` が真なら、読んだ識別子を監査に残す。
   */
  async readFor(meetingId: string, disclose = false) {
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
      ...this.c.guards,
    ])
    const rows = result?.results ?? []
    if (disclose)
      await this.c.disclose(
        storage.target,
        rows.map((row) => ({ id: row.record_id, revision: 1 })),
      )
    return rows.map(
      (row): StoredMinutesSignature & { actor_account_id: string; recorded_at: string } => {
        const { expected_revision: _, ...signature } = parse(row)
        return {
          ...signature,
          actor_account_id: row.actor_account_id,
          recorded_at: row.recorded_at,
        }
      },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, signatures, {
      id,
      key,
      compare: "first",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  save(signature: MinutesSignatureEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: signature.snapshot, key })
  }
}
