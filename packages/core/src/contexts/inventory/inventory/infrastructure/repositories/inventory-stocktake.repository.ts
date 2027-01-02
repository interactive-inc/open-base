import { InventoryEntryAdapter } from "@open-base/core/inventory/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryMovementRepository } from "@open-base/core/inventory/inventory/infrastructure/repositories/inventory-movement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { inventoryStocktakeRevisions as stocktakes } from "@open-base/core/database/schema/inventory/inventory"
import { InventoryStocktakeChangeValue } from "@open-base/core/inventory/inventory/domain/values/inventory-stocktake-change.value"
import { InventoryStocktakeEntity } from "@open-base/core/inventory/inventory/domain/entities/inventory-stocktake.entity"
import { z } from "zod"

/** 保存した棚卸の版。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  location_id: z.string(),
  counted_on: z.string(),
  status: z.enum(["counting", "fixed"]),
  lines: z.array(
    z.strictObject({ item_id: z.string(), counted_quantity: z.number(), unit: z.string() }),
  ),
  adjustment_id: z.string().nullable(),
  reason: z.string(),
})

const storage = { table: stocktakes, target: "inventory_stocktake" }

/** 一度に読む版の数。 */
const PAGE = 500

const atLocations = (ids: readonly string[]) =>
  sql`json_extract(current.snapshot_json, '$.location_id') IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`

export class InventoryStocktakeRepository {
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
    const page = omitKeys(query, ["location_id"])

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: query.location_id === undefined ? undefined : atLocations([query.location_id]),
      },
      page,
    )
  }

  /**
   * 指した置き場のすべての棚卸のすべての版を、棚卸ごとに版の昇順で読む。入出庫と棚卸を確かめるための読み取りで、
   * 監査に残すのは返す記録を決めた呼び出し側。
   */
  async readAtLocations(locationIds: readonly string[]): Promise<InventoryStocktakeEntity[]> {
    if (locationIds.length === 0) {
      return []
    }

    const silent = { ...this.c.var.revisions.access, disclose: async () => {} }
    const rows: InventoryStocktakeEntity[] = []

    for (let offset = 0; ; offset += PAGE) {
      const page = await this.c.var.revisions
        .forActor(silent)
        .read<z.infer<typeof rowSchema>>(
          { ...storage, predicate: () => sql`0`, scope: atLocations(locationIds) },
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

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(stocktakes, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /**
   * 棚卸の版を足す。`entryCount` は確かめた時に読んだ置き場の増減の数で、保存の時にも変わっていないことを同じバッチで
   * 確かめる。確定の版では差異の調整を先に足すので、版を足すtriggerは調整の後の在庫が数えた数と一致することを
   * 確かめられる。
   */
  save(stocktake: InventoryStocktakeEntity, key: string, entryCount: number) {
    const filter = { location_id: stocktake.version.location_id }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(stocktake),
      key,
      references: [
        new InventoryEntryAdapter(this.c).requireCount(filter, entryCount),
        ...(stocktake.adjustment
          ? new InventoryMovementRepository(this.c).prepare(stocktake.adjustment, key)
          : []),
      ],
    })
  }

  private toRow(stocktake: InventoryStocktakeEntity): z.infer<typeof rowSchema> {
    return {
      id: stocktake.id,
      expected_revision: stocktake.version.expected_revision,
      location_id: stocktake.version.location_id,
      counted_on: stocktake.version.counted_on,
      status: stocktake.version.status,
      lines: stocktake.version.lines,
      adjustment_id: stocktake.version.adjustment_id,
      reason: stocktake.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new InventoryStocktakeEntity({
      version: new InventoryStocktakeChangeValue({
        id: row.id,
        expected_revision: row.expected_revision,
        location_id: row.location_id,
        counted_on: row.counted_on,
        status: row.status,
        lines: row.lines,
        adjustment_id: row.adjustment_id,
        reason: row.reason,
      }),
      adjustment: null,
    })
  }
}
