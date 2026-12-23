import { InventoryValuationRules } from "@open-base/core/commerce/inventory/lib/inventory-valuation.rule"
import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryItemRevisions as items } from "@open-base/core/database/schema/commerce/inventory"
import type { InventoryItemEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-item.entity"
import {
  type StoredInventoryItem,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した品目の版。 */
const snapshotSchema = z.strictObject({
  id: inventoryFieldsRules.id,
  expected_revision: inventoryFieldsRules.revision,
  /** 指す商品・サービスの識別子と、この版を決めたときに確かめた商品の版。 */
  offering: z.strictObject({
    id: inventoryFieldsRules.id,
    revision: z.number().int().min(1).max(2147483647),
  }),
  /** 品目の名前。色や大きさなど、同じ商品の中で区別する名前を含めてよい。 */
  name: inventoryFieldsRules.text(200),
  code: inventoryFieldsRules.text(100).nullable(),
  unit: inventoryFieldsRules.unitSchema,
  negative_on_hand: z.enum(["reject", "allow"]).default("reject"),
  valuation_method: z.enum(InventoryValuationRules.INVENTORY_VALUATION_METHODS).nullable(),
  status: z.enum(["active", "discontinued"]),
  effective_on: inventoryFieldsRules.date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: inventoryFieldsRules.text(1000).optional(),
})

type ItemSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: items, target: "inventory_item" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class InventoryItemRepository {
  static revisionOf(entity: InventoryItemEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      offering: entity.offering,
      name: entity.name,
      code: entity.code,
      unit: entity.unit,
      negative_on_hand: entity.negativeOnHand,
      valuation_method: entity.valuationMethod,
      status: entity.status,
      effective_on: entity.effectiveOn,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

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
    const offering_id = query.offering_id
    const page = omitKeys(query, ["offering_id"])

    return this.c.var.revisions.read<ItemSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.code'), '')), lower(${search})) > 0`,
        scope:
          offering_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.offering.id') = ${offering_id}`,
      },
      page,
    )
  }

  /**
   * 指した品目のすべての版を、品目ごとに版の昇順で読む。入出庫と棚卸を確かめるための読み取りで、監査に残すのは
   * 返す記録を決めた呼び出し側。
   */
  async readVersions(ids: readonly string[]): Promise<Map<string, StoredInventoryItem[]>> {
    if (ids.length === 0) {
      return new Map()
    }

    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const scope = sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
    const rows: StoredInventoryItem[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<ItemSnapshot>(
          { ...storage, predicate: () => sql`0`, scope },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return inventoryLedgerRules.groupVersions(rows)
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 品目の版を足す。`entryCount` は確かめた時に読んだ増減の数で、保存の時にも変わっていないことを同じバッチで確かめる。 */
  save(item: InventoryItemEntity, key: string, entryCount: number) {
    return this.c.var.revisions.save(storage, {
      command: InventoryItemRepository.revisionOf(item),
      key,
      references:
        item.expectedRevision === 0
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
}
