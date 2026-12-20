import { sql, type SQL } from "drizzle-orm"
import { fixedAssetRunRevisions as runs } from "@open-base/core/database/schema/accounting/fixed-asset/fixed-assets"
import {
  fixedAssetRunSnapshotSchema,
  type FixedAssetRunEntity,
  type FixedAssetRunSnapshot,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: runs, target: "fixed_asset_run" }
const parse = (row: { snapshot_json: string }) =>
  fixedAssetRunSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export type FixedAssetRunQuery = CatalogQuery &
  Readonly<{
    through_month?: string
    /** 事業年度の初日で絞る。 */
    fiscal_year_starts_on?: string
  }>

export class FixedAssetRunRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は理由に一致させる。 */
  list(query: FixedAssetRunQuery) {
    const conditions: SQL[] = []
    if (query.through_month !== undefined)
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.through_month') = ${query.through_month}`,
      )
    if (query.fiscal_year_starts_on !== undefined)
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.fiscal_year.starts_on') = ${query.fiscal_year_starts_on}`,
      )
    return readCatalogRevisions<FixedAssetRunSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, runs, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(run: FixedAssetRunEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: run.snapshot, key, references })
  }
}
