import { sql } from "drizzle-orm"
import { inventoryLocationRevisions as locations } from "@open-base/core/database/schema/commerce/inventory/inventory"
import {
  inventoryLocationCommandSchema,
  type InventoryLocationCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import type { InventoryLocationEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-location.entity"
import {
  groupVersions,
  type StoredInventoryLocation,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: locations, target: "inventory_location" }
const parse = (row: { snapshot_json: string }) =>
  inventoryLocationCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

export class InventoryLocationRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 置き場の最新の版か、一つの置き場のすべての版を返す。名前と符号で探せる。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      search?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    return readCatalogRevisions<InventoryLocationCommand>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.code'), '')), lower(${search})) > 0`,
      },
      query,
    )
  }

  /**
   * 指した置き場のすべての版を、置き場ごとに版の昇順で読む。入出庫と棚卸を確かめるための読み取りで、監査に残すのは
   * 返す記録を決めた呼び出し側。
   */
  async readVersions(ids: readonly string[]): Promise<Map<string, StoredInventoryLocation[]>> {
    if (ids.length === 0) return new Map()
    const silent = { ...this.c, disclose: async () => {} }
    const scope = sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
    const rows: StoredInventoryLocation[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await readCatalogRevisions<InventoryLocationCommand>(
        silent,
        { ...storage, predicate: () => sql`0`, scope },
        { offset, limit: PAGE, history: true },
      )
      rows.push(...page)
      if (page.length < PAGE) return groupVersions(rows)
    }
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, locations, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(location: InventoryLocationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: location.snapshot, key, references })
  }

  /**
   * 置き場を全ての版ごと消し、消したことを同じバッチで監査に残す。入出庫の増減の行か棚卸が指す置き場は、triggerが削除を
   * 拒否する。
   */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.c, storage, command)
  }
}
