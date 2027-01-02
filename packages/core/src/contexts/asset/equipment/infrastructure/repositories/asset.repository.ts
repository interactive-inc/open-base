import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { equipmentCatalogRevisions } from "@open-base/core/database/schema/asset/equipment"
import { z } from "zod"
import { AssetEntity } from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: equipmentCatalogRevisions, target: null }

/** 保存した版のJSONの形。点検の結果（`inspection`）は、残す前に記録した版には無い。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  tag: z.string(),
  kind: z.enum(["equipment", "facility"]),
  name: z.string(),
  location: z.string().nullable(),
  action: z.enum(["register", "amend", "inspect", "lend", "return", "repair", "restore", "retire"]),
  holder_id: z.string().nullable(),
  due_on: z.string().nullable(),
  status: z.enum(["available", "lent", "repair", "retired"]),
  performed_by: z.string().regex(/^\S{1,128}$/),
  inspected_at: z.iso.datetime().nullable(),
  recorded_inspection: z
    .strictObject({
      on: z.string(),
      result: z.enum(["present", "damaged", "missing"]),
      note: z.string().nullable(),
    })
    .optional(),
  inspection: z
    .strictObject({
      on: z.string(),
      result: z.enum(["present", "damaged", "missing"]),
      note: z.string().nullable(),
    })
    .nullable()
    .default(null),
  reason: z.string().optional(),
})

type AssetQuery = CatalogQuery &
  Readonly<{ not_inspected_since?: string; inspection_result?: "present" | "damaged" | "missing" }>

export class AssetRepository {
  constructor(private readonly c: Context) {}

  /**
   * 備品と施設の最新の版か、一つの記録のすべての版を返す。点検の結果で絞るときは、最後の点検の結果を比べ、廃棄した物を
   * 除く。現物が無い物と壊れている物を見つけて、廃棄に回すために使う。
   */
  async list(query: AssetQuery) {
    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(snapshot_json,'$.tag')),lower(${search}))>0 OR instr(lower(json_extract(snapshot_json,'$.location')),lower(${search}))>0`,
        scope: and(
          query.inspection_result || query.not_inspected_since
            ? sql`json_extract(current.snapshot_json, '$.status') <> 'retired'`
            : undefined,
          query.inspection_result &&
            sql`json_extract(current.snapshot_json, '$.inspection.result') = ${query.inspection_result}`,
          query.not_inspected_since
            ? sql`coalesce(json_extract(current.snapshot_json, '$.inspection.on'), '') < ${query.not_inspected_since}`
            : undefined,
        ),
      },
      query,
    )

    return rows.map((row) => ({
      ...row,
      inspection: row.inspection ?? null,
      recorded_inspection:
        row.recorded_inspection ?? (row.action === "inspect" ? row.inspection : null),
    }))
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

  save(asset: AssetEntity, key: string, guard?: D1PreparedStatement) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(asset),
      key,
      references: guard ? [guard] : [],
    })
  }

  /** 備品か施設を全ての版ごと消す。 */
  delete(
    command: RevisionToDelete,
    fixedAssetGuard?: D1PreparedStatement,
    bookingGuard?: D1PreparedStatement,
  ) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references: [
        ...(fixedAssetGuard ? [fixedAssetGuard] : []),
        ...(bookingGuard ? [bookingGuard] : []),
      ],
    })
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
      inspection: asset.inspection,
      recorded_inspection: asset.version.inspection,
      reason: asset.version.reason,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new AssetEntity({
      version: new AssetChangeValue({
        ...omitKeys(row, [
          "status",
          "performed_by",
          "inspected_at",
          "inspection",
          "recorded_inspection",
        ]),
        inspection:
          row.recorded_inspection ??
          (row.action === "inspect" && row.inspection ? row.inspection : undefined),
      }),
      status: row.status,
      performedBy: row.performed_by,
      inspectedAt: row.inspected_at,
      inspection: row.inspection,
    })
  }
}
