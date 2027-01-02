import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryItemRevisions as items } from "@open-base/core/database/schema/inventory/inventory"
import { InventoryItemChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-item-change.value"
import { InventoryItemEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-item.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した品目の版。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  offering: z.strictObject({ id: z.string(), revision: z.number() }),
  name: z.string(),
  code: z.string().nullable(),
  unit: z.string(),
  negative_on_hand: z.enum(["reject", "allow"]).default("reject"),
  valuation_method: z.enum(["moving_average", "total_average"]).nullable(),
  status: z.enum(["active", "discontinued"]),
  effective_on: z.string(),
  reason: z.string().optional(),
})

const storage = { table: items, target: "inventory_item" }

/** 一度に読む版の数。 */
const PAGE = 500

export class InventoryItemRepository {
  constructor(private readonly c: Context) {}

  /** 品目の最新の版か、一つの品目のすべての版を返す。名前と符号で探し、商品の識別子で絞れる。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      search?: string
      offering_id?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const page = omitKeys(query, ["offering_id"])

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.code'), '')), lower(${search})) > 0`,
        scope:
          query.offering_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.offering.id') = ${query.offering_id}`,
      },
      page,
    )
  }

  /**
   * 指した品目のすべての版を、品目ごとに版の昇順で読む。入出庫と棚卸を確かめるための読み取りで、監査に残すのは
   * 返す記録を決めた呼び出し側。
   */
  async readVersions(ids: readonly string[]): Promise<InventoryItemEntity[]> {
    if (ids.length === 0) {
      return []
    }

    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const scope = sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
    const rows: InventoryItemEntity[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<z.infer<typeof rowSchema>>(
          { ...storage, predicate: () => sql`0`, scope },
          { offset, limit: PAGE, history: true },
        )

      rows.push(
        ...page.map((row) => this.toEntity({ ...row, expected_revision: row.revision - 1 })),
      )

      if (page.length < PAGE) {
        return rows
      }
    }
  }

  /** 返す品目の識別子と版を監査に残す。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>) {
    return this.c.var.revisions.access.disclose(storage.target, records)
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(items, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 品目の版を足す。`entryCount` は確かめた時に読んだ増減の数で、保存の時にも変わっていないことを同じバッチで確かめる。 */
  save(item: InventoryItemEntity, key: string, entryCount: number) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(item),
      key,
      references:
        item.version.expected_revision === 0
          ? []
          : [new InventoryEntryAdapter(this.c).requireCount({ item_id: item.id }, entryCount)],
    })
  }

  /**
   * 品目を全ての版ごと消し、消したことを同じバッチで監査に残す。入出庫の増減の行か棚卸が指す品目は、triggerが削除を
   * 拒否する。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(item: InventoryItemEntity): z.infer<typeof rowSchema> {
    return {
      id: item.id,
      expected_revision: item.version.expected_revision,
      offering: item.version.offering,
      name: item.version.name,
      code: item.version.code,
      unit: item.version.unit,
      negative_on_hand: item.version.negative_on_hand,
      valuation_method: item.version.valuation_method,
      status: item.version.status,
      effective_on: item.version.effective_on,
      reason: item.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new InventoryItemEntity({
      version: new InventoryItemChangeValue({
        id: row.id,
        expected_revision: row.expected_revision,
        offering: row.offering,
        name: row.name,
        code: row.code,
        unit: row.unit,
        negative_on_hand: row.negative_on_hand,
        valuation_method: row.valuation_method,
        status: row.status,
        effective_on: row.effective_on,
        reason: row.reason,
      }),
    })
  }
}
