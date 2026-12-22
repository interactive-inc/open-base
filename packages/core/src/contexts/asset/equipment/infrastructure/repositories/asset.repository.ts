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

const storage = { table: equipmentCatalogRevisions, target: null }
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

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(asset: AssetEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: AssetRepository.revisionOf(asset),
      key,
    })
  }

  /** 備品か施設を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }
}
