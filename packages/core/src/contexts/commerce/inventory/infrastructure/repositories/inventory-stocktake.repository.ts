import { inventoryFieldsRules } from "@open-base/core/commerce/inventory/lib/inventory-fields-rules"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryStocktakeRevisions as stocktakes } from "@open-base/core/database/schema/commerce/inventory"
import type { InventoryStocktakeEntity } from "@open-base/core/commerce/inventory/domain/entities/inventory-stocktake.entity"
import {
  type StoredInventoryStocktake,
  inventoryLedgerRules,
} from "@open-base/core/commerce/inventory/lib/inventory-ledger-rules"
import { z } from "zod"

/** 棚卸の一行。数えた数量は0以上の整数。 */
const lineSchema = z.strictObject({
  item_id: inventoryFieldsRules.id,
  counted_quantity: z.number().int().min(0).max(inventoryFieldsRules.MAX_QUANTITY),
  unit: inventoryFieldsRules.unitSchema,
})

/** 保存した棚卸の版。 */
const snapshotSchema = z
  .strictObject({
    id: inventoryFieldsRules.id,
    expected_revision: inventoryFieldsRules.revision,
    location_id: inventoryFieldsRules.id,
    counted_on: inventoryFieldsRules.date,
    status: z.enum(["counting", "fixed"]),
    lines: inventoryFieldsRules.oneLinePerItem(lineSchema, 0),
    adjustment_id: inventoryFieldsRules.id.nullable(),
    reason: inventoryFieldsRules.text(1000),
  })
  .refine(
    (value) => (value.status === "fixed") === (value.adjustment_id !== null),
    "a fixed stocktake names its adjustment and a counting one does not",
  )
  .refine(
    (value) => value.status === "counting" || value.lines.length > 0,
    "a fixed stocktake counts at least one item",
  )

type StocktakeSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: stocktakes, target: "inventory_stocktake" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 一度に読む版の数。 */
const PAGE = 500

const atLocations = (ids: readonly string[]) =>
  sql`json_extract(current.snapshot_json, '$.location_id') IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`

export class InventoryStocktakeRepository {
  static revisionOf(entity: InventoryStocktakeEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      location_id: entity.locationId,
      counted_on: entity.countedOn,
      status: entity.status,
      lines: entity.lines,
      adjustment_id: entity.adjustmentId,
      reason: entity.reason,
    }
  }

  constructor(private readonly c: Context) {}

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
    const location_id = query.location_id
    const page = omitKeys(query, ["location_id"])

    return this.c.var.revisions.read<StocktakeSnapshot>(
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
    if (locationIds.length === 0) {
      return new Map()
    }

    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const rows: StoredInventoryStocktake[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<StocktakeSnapshot>(
          { ...storage, predicate: () => sql`0`, scope: atLocations(locationIds) },
          { offset, limit: PAGE, history: true },
        )

      rows.push(...page)

      if (page.length < PAGE) {
        return inventoryLedgerRules.groupVersions(rows)
      }
    }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(stocktakes, {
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

  /**
   * 棚卸の版を足す。`entryCount` は確かめた時に読んだ置き場の増減の数で、保存の時にも変わっていないことを同じバッチで
   * 確かめる。確定の版では差異の調整を先に足すので、版を足すtriggerは調整の後の在庫が数えた数と一致することを
   * 確かめられる。
   */
  save(stocktake: InventoryStocktakeEntity, key: string, entryCount: number) {
    const filter = { location_id: stocktake.locationId }

    return this.c.var.revisions.save(storage, {
      command: InventoryStocktakeRepository.revisionOf(stocktake),
      key,
      references: [
        new InventoryEntryAdapter(this.c).requireCount(filter, entryCount),
        ...(stocktake.adjustment
          ? new InventoryMovementRepository(this.c).prepare(stocktake.adjustment, key)
          : []),
      ],
    })
  }
}
