import { sql } from "drizzle-orm"
import { inventoryStocktakeRevisions as stocktakes } from "@open-base/core/database/schema/commerce/inventory/inventory"
import {
  inventoryStocktakeCommandSchema,
  type InventoryStocktakeCommand,
} from "@open-base/core/commerce/inventory/domain/inventory-command"
import type { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import {
  groupVersions,
  type StoredInventoryStocktake,
} from "@open-base/core/commerce/inventory/domain/values/inventory-ledger.value"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: stocktakes, target: "inventory_stocktake" }
const parse = (row: { snapshot_json: string }) =>
  inventoryStocktakeCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

const atLocations = (ids: readonly string[]) =>
  sql`json_extract(current.snapshot_json, '$.location_id') IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`

export class InventoryStocktakeRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 棚卸の最新の版か、一つの棚卸のすべての版を返す。置き場で絞れる。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      location_id?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { location_id, ...page } = query
    return readCatalogRevisions<InventoryStocktakeCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: location_id === undefined ? undefined : atLocations([location_id]),
      },
      page,
    )
  }

  /**
   * 指した置き場のすべての棚卸のすべての版を、棚卸ごとに版の昇順で読む。入出庫と棚卸を確かめるための読み取りで、
   * 監査に残すのは返す記録を決めた呼び出し側。
   */
  async readAtLocations(
    locationIds: readonly string[],
  ): Promise<Map<string, StoredInventoryStocktake[]>> {
    if (locationIds.length === 0) return new Map()
    const silent = { ...this.c, disclose: async () => {} }
    const rows: StoredInventoryStocktake[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await readCatalogRevisions<InventoryStocktakeCommand>(
        silent,
        { ...storage, predicate: () => sql`0`, scope: atLocations(locationIds) },
        { offset, limit: PAGE, history: true },
      )
      rows.push(...page)
      if (page.length < PAGE) return groupVersions(rows)
    }
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, stocktakes, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 棚卸の版を足す。`references` は保存の前に並べる文で、確定の版では差異の調整を足す文を含める。調整を先に足すので、
   * 版を足すtriggerは調整の後の在庫が数えた数と一致することを確かめられる。
   */
  save(
    stocktake: InventoryStocktakeEntity,
    key: string,
    references: readonly D1PreparedStatement[],
  ) {
    return saveCatalogRevision(this.c, storage, { command: stocktake.snapshot, key, references })
  }
}
