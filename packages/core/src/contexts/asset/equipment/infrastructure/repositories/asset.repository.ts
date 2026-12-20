import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { sql } from "drizzle-orm"
import { equipmentCatalogRevisions } from "@open-base/core/database/schema/asset/equipment/equipment"
import {
  assetSnapshotSchema,
  type AssetEntity,
  type AssetSnapshot,
} from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: equipmentCatalogRevisions, target: "asset" }
export class AssetRepository {
  constructor(private readonly context: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<AssetSnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json,'$.tag')),lower(${search}))>0 OR instr(lower(json_extract(snapshot_json,'$.location')),lower(${search}))>0`,
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.context, equipmentCatalogRevisions, {
      id: id,
      key,
      compare: "latest",
    })
    const parse = (row: { snapshot_json: string }) =>
      assetSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(asset: AssetEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.context, storage, { command: asset.snapshot, key, references })
  }
  /**
   * 備品か施設を全ての版ごと消し、消したことを同じバッチで監査に残す。施設の予約など他の業務からの参照は
   * `references` で、削除と同じバッチで確かめる。
   */
  delete(command: CatalogDeletionCommand, references: readonly D1PreparedStatement[]) {
    return deleteCatalogRecord(this.context, storage, { ...command, references })
  }
}
