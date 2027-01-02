import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, asc, eq, lte, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  inventoryTracedEntries as entries,
  inventoryItemRevisions as items,
} from "@open-base/core/database/schema/inventory/inventory"
import { InventoryEntryValue } from "@open-base/core/inventory/inventory/domain/values/inventory-entry.value"
import { InventoryLedgerValue } from "@open-base/core/inventory/inventory/domain/values/inventory-ledger.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 読む増減の範囲。品目と置き場の組の一覧、品目、置き場のどれかで絞る。 */
type InventoryEntryFilter = Readonly<{
  pairs?: ReadonlyArray<Readonly<{ item_id: string; location_id: string }>>
  item_id?: string
  location_id?: string
}>

/** `inventory_entries` から読む行。 */
type InventoryEntryRow = Readonly<{
  movement_id: string
  line_index: number
  kind: "receipt" | "issue" | "transfer" | "adjustment"
  item_id: string
  location_id: string
  effective_on: string
  quantity: number
  unit: string
  unit_cost_yen: number | null
  stocktake_id: string | null
  recorded_at: string
  lot_number: string | null
  serial_number: string | null
  expires_on: string | null
}>

/** 一度に読む行の数。 */
const PAGE = 1000

const columns = {
  movement_id: entries.movementId,
  line_index: entries.lineIndex,
  kind: entries.kind,
  item_id: entries.itemId,
  location_id: entries.locationId,
  effective_on: entries.effectiveOn,
  quantity: entries.quantity,
  unit: entries.unit,
  unit_cost_yen: entries.unitCostYen,
  stocktake_id: entries.stocktakeId,
  recorded_at: entries.recordedAt,
  lot_number: entries.lotNumber,
  serial_number: entries.serialNumber,
  expires_on: entries.expiresOn,
}

/**
 * 入出庫を品目と置き場ごとの増減に分けた行（`inventory_entries`）を読む。行は入出庫を足したtriggerが書き、ここでは
 * 書かない。
 */
export class InventoryEntryAdapter {
  constructor(private readonly c: Context) {}

  /**
   * 範囲の増減をすべて、有効日と記録した順に読む。入出庫、棚卸、品目と置き場の版を確かめ、評価を求めるための読み取りで、
   * 監査に残すのは返す記録を決めた呼び出し側。範囲を指さなければ何も読まない。
   */
  async readLedger(filter: InventoryEntryFilter): Promise<InventoryLedgerValue> {
    const condition = this.conditionOf(filter)

    if (condition === undefined || filter.pairs?.length === 0) {
      return new InventoryLedgerValue({ entries: [] })
    }

    const rows: InventoryEntryValue[] = []

    for (let offset = 0; ; offset += PAGE) {
      const result = (
        await this.c.env.DB.batch<InventoryEntryRow>([
          toD1Statement(
            this.c.env.DB,
            new QueryBuilder()
              .select(columns)
              .from(entries)
              .where(condition)
              .orderBy(
                asc(entries.effectiveOn),
                asc(entries.recordedAt),
                asc(entries.movementId),
                asc(entries.lineIndex),
                asc(entries.locationId),
              )
              .limit(PAGE)
              .offset(offset),
          ),
          ...this.c.var.revisions.access.guards,
        ])
      )[0]

      const page = result?.results ?? []

      rows.push(...page.map((row) => new InventoryEntryValue(row)))

      if (page.length < PAGE) {
        return new InventoryLedgerValue({ entries: rows })
      }
    }
  }

  /** 読んだ範囲の増減の数が保存の時にも変わっていないことを、保存と同じバッチで確かめる文。 */
  requireCount(filter: InventoryEntryFilter, count: number) {
    const condition = this.conditionOf(filter) ?? sql`0`

    return batchGuard(
      this.c.env.DB,
      sql`(SELECT count(*) FROM ${entries} WHERE ${condition}) = ${count}`,
    )
  }

  /**
   * ある日の終わりの、品目と置き場ごとの在庫の数を返す。0の組は返さない。品目か置き場で絞れる。返した品目の識別子と、
   * その時の最新の版を監査に残す。
   */
  async readOnHand(query: Readonly<{ as_of: string; item_id?: string; location_id?: string }>) {
    const latestRevision = sql<number>`(SELECT max(${items.revision}) FROM ${items} WHERE ${items.recordId} = ${entries.itemId})`

    const result = (
      await this.c.env.DB.batch<{
        item_id: string
        location_id: string
        quantity: number
        item_revision: number
      }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({
              item_id: entries.itemId,
              location_id: entries.locationId,
              quantity: sql<number>`sum(${entries.quantity})`.as("quantity"),
              item_revision: latestRevision.as("item_revision"),
            })
            .from(entries)
            .where(
              and(
                lte(entries.effectiveOn, query.as_of),
                this.conditionOf({ item_id: query.item_id, location_id: query.location_id }),
              ),
            )
            .groupBy(entries.itemId, entries.locationId)
            .having(sql`sum(${entries.quantity}) != 0`)
            .orderBy(asc(entries.itemId), asc(entries.locationId)),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("inventory_read_unavailable")
    }

    const rows = result.results
    const disclosed = new Map(rows.map((row) => [row.item_id, row.item_revision]))

    await this.c.var.revisions.access.disclose(
      "inventory_item",
      [...disclosed].map((entry) => ({ id: entry[0], revision: entry[1] })),
    )

    return rows.map((source) => omitKeys(source, ["item_revision"]))
  }

  /** 範囲を指す条件。どの項目も指さなければ undefined。 */
  private conditionOf(filter: InventoryEntryFilter): SQL | undefined {
    return and(
      filter.pairs === undefined
        ? undefined
        : sql`EXISTS (SELECT 1 FROM json_each(${JSON.stringify(filter.pairs)}) pair
            WHERE json_extract(pair.value, '$.item_id') = ${entries.itemId}
              AND json_extract(pair.value, '$.location_id') = ${entries.locationId})`,
      filter.item_id === undefined ? undefined : eq(entries.itemId, filter.item_id),
      filter.location_id === undefined ? undefined : eq(entries.locationId, filter.location_id),
    )
  }
}
