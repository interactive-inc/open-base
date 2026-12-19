import {
  assetSnapshotSchema,
  type AssetEntity,
  type AssetSnapshot,
} from "@/contexts/asset/equipment/domain/entities/asset.entity"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "equipment_catalog_revisions", target: "asset" }
export class AssetRepository {
  constructor(private readonly context: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<AssetSnapshot>(
      this.context,
      {
        ...storage,
        predicate:
          "instr(lower(json_extract(snapshot_json,'$.tag')),lower(?2))>0 OR instr(lower(json_extract(snapshot_json,'$.location')),lower(?2))>0",
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const { db, guards, accountId } = this.context
    const [replay, current] = await db.batch<{ snapshot_json: string; revision: number }>([
      db
        .prepare(
          "SELECT revision,snapshot_json FROM equipment_catalog_revisions WHERE actor_account_id=? AND idempotency_key=?",
        )
        .bind(accountId, key),
      db
        .prepare(
          "SELECT revision,snapshot_json FROM equipment_catalog_revisions WHERE record_id=? ORDER BY revision DESC LIMIT 1",
        )
        .bind(id),
      ...guards,
    ])
    const saved = replay?.results[0],
      original = current?.results[0]
    const parse = (row: { snapshot_json: string }) =>
      assetSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: saved ? { snapshot: parse(saved), revision: saved.revision } : null,
      original: original ? parse(original) : null,
    }
  }
  save(asset: AssetEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.context, storage, { command: asset.snapshot, key, references })
  }
}
