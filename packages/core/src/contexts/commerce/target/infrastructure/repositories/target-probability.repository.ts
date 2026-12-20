import { sql, type SQL } from "drizzle-orm"
import { targetProbabilityRevisions as probabilities } from "@open-base/core/database/schema/commerce/target/targets"
import {
  targetProbabilityRecordSchema,
  type TargetProbabilityEntity,
  type TargetProbabilityRecord,
} from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: probabilities, target: "target_probability" }
const parse = (row: { snapshot_json: string }) =>
  targetProbabilityRecordSchema.parse(JSON.parse(row.snapshot_json))

export type TargetProbabilityQuery = CatalogQuery & Readonly<{ active_on?: string }>

export class TargetProbabilityRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 期間の確度を一覧する。`active_on` はその日を期間に含む確度に絞る。 */
  list(query: TargetProbabilityQuery) {
    const scope: SQL | undefined =
      query.active_on === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.starts_on') <= ${query.active_on}
          AND json_extract(current.snapshot_json, '$.ends_on') >= ${query.active_on}`
    return readCatalogRevisions<TargetProbabilityRecord>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, probabilities, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { record: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 期間がちょうど一致する確度の最新の版。 */
  async forPeriod(
    period: Readonly<{ starts_on: string; ends_on: string }>,
  ): Promise<Readonly<{ revision: number; record: TargetProbabilityRecord }> | null> {
    const { db, guards } = this.c
    const [result] = await db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        db,
        sql`SELECT current.revision, current.snapshot_json FROM ${probabilities} current
          WHERE current.record_id = (
            SELECT first.record_id FROM ${probabilities} first
            WHERE first.revision = 1
              AND json_extract(first.snapshot_json, '$.starts_on') = ${period.starts_on}
              AND json_extract(first.snapshot_json, '$.ends_on') = ${period.ends_on}
          )
          ORDER BY current.revision DESC LIMIT 1`,
      ),
      ...guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, record: parse(row) } : null
  }

  /** 確度の最新の版が、保存するまで指定の版のままであることを確かめる文。 */
  requireUnchanged(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(revision) FROM ${probabilities} WHERE record_id = ${id}) = ${revision}`,
    )
  }

  save(probability: TargetProbabilityEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: probability.record, key })
  }

  /** 確度を全ての版ごと消し、消したことを同じバッチで監査に残す。見込みの写しが指す確度は trigger が拒否する。 */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.c, storage, command)
  }
}
