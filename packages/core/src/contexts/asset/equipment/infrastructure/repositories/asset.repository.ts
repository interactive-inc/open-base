import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { equipmentCatalogRevisions } from "@open-base/core/database/schema/asset/equipment/equipment"
import {
  assetSnapshotSchema,
  type AssetEntity,
  type AssetSnapshot,
} from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: equipmentCatalogRevisions, target: "asset" }
export class AssetRepository {
  static revisionOf(entity: AssetEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      tag: entity.tag,
      kind: entity.kind,
      name: entity.name,
      location: entity.location,
      action: entity.action,
      holder_id: entity.holderId,
      due_on: entity.dueOn,
      status: entity.status,
      performed_by: entity.performedBy,
      inspected_at: entity.inspectedAt,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<AssetSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json,'$.tag')),lower(${search}))>0 OR instr(lower(json_extract(snapshot_json,'$.location')),lower(${search}))>0`,
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(equipmentCatalogRevisions, {
      id: id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    const parse = (row: { snapshot_json: string }) =>
      assetSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(asset: AssetEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: AssetRepository.revisionOf(asset),
      key,
      references,
    })
  }
  /**
   * 備品か施設を全ての版ごと消し、消したことを同じバッチで監査に残す。施設の予約など他の業務からの参照は
   * `references` で、削除と同じバッチで確かめる。
   */
  delete(command: RevisionToDelete, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references,
    })
  }
}
