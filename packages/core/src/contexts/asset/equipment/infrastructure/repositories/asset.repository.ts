import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { equipmentCatalogRevisions } from "@open-base/core/database/schema/asset/equipment"
import { z } from "zod"
import { AssetEntity } from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: equipmentCatalogRevisions, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  tag: z.string(),
  kind: z.enum(["equipment", "facility"]),
  name: z.string(),
  location: z.string(),
  action: z.enum(["register", "amend", "inspect", "lend", "return", "repair", "restore", "retire"]),
  holder_id: z.string().nullable(),
  due_on: z.string().nullable(),
  status: z.enum(["available", "lent", "repair", "retired"]),
  performed_by: z.uuid(),
  inspected_at: z.iso.datetime().nullable(),
  reason: z.string().optional(),
})

export class AssetRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 最新の版の番号。記録が無ければ null。 */
  async latestRevision(id: string): Promise<number | null> {
    const rows = await this.list({ id, history: false, offset: 0, limit: 1 })

    return rows[0]?.revision ?? null
  }

  save(asset: AssetEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(asset), key })
  }

  /** 備品か施設を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(asset: AssetEntity): z.infer<typeof rowSchema> {
    return {
      id: asset.id,
      expected_revision: asset.version.expected_revision,
      tag: asset.version.tag,
      kind: asset.version.kind,
      name: asset.version.name,
      location: asset.version.location,
      action: asset.version.action,
      holder_id: asset.version.holder_id,
      due_on: asset.version.due_on,
      status: asset.status,
      performed_by: asset.performedBy,
      inspected_at: asset.inspectedAt,
      reason: asset.version.reason,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new AssetEntity({
      version: new AssetChangeValue(omitKeys(row, ["status", "performed_by", "inspected_at"])),
      status: row.status,
      performedBy: row.performed_by,
      inspectedAt: row.inspected_at,
    })
  }
}
