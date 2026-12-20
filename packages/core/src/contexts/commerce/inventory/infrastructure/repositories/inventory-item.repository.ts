import { sql } from "drizzle-orm"
import { inventoryItemRevisions as items } from "@open-base/core/database/schema/commerce/inventory/inventory"
import {
  inventoryItemCommandSchema,
  type InventoryItemCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import type { InventoryItemEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-item.entity"
import {
  groupVersions,
  type StoredInventoryItem,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: items, target: "inventory_item" }
const parse = (row: { snapshot_json: string }) =>
  inventoryItemCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class InventoryItemRepository {
  constructor(private readonly c: CatalogStorageContext) {}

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
    const { offering_id, ...page } = query
    return readCatalogRevisions<InventoryItemCommand>(
      this.c,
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
    if (ids.length === 0) return new Map()
    const silent = { ...this.c, disclose: async () => {} }
    const scope = sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
    const rows: StoredInventoryItem[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await readCatalogRevisions<InventoryItemCommand>(
        silent,
        { ...storage, predicate: () => sql`0`, scope },
        { offset, limit: PAGE, history: true },
      )
      rows.push(...page)
      if (page.length < PAGE) return groupVersions(rows)
    }
  }

  /** 返す品目の識別子と版を監査に残す。 */
  disclose(records: ReadonlyArray<{ id: string; revision: number }>) {
    return this.c.disclose(storage.target, records)
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, items, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(item: InventoryItemEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: item.snapshot, key, references })
  }

  /**
   * 品目を全ての版ごと消し、消したことを同じバッチで監査に残す。入出庫の増減の行か棚卸が指す品目は、triggerが削除を
   * 拒否する。
   */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.c, storage, command)
  }
}
