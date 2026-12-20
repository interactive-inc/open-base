import { and, asc, inArray, lte, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { inventoryEntries as entries } from "@open-base/core/database/schema/commerce/inventory/inventory"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 指した品目の、ある日の終わりの置き場ごとの在庫の数を読む。受注や購買の合成側が、引き当てや発注の判断の材料として
 * 数量だけを読むための公開の読み取りで、入出庫の中身、単価、根拠は返さない。0の組は返さない。引き当ての予約はせず、
 * 読んだ数が保存の時にも変わらないことは保証しない。
 */
export async function readOnHandQuantities(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  query: Readonly<{ item_ids: readonly string[]; as_of: string }>,
) {
  if (query.item_ids.length === 0) return []
  // D1の結果はDrizzleの写像を通らないので、行は表の列名で読む。
  const [result] = await c.db.batch<{ item_id: string; location_id: string; quantity: number }>([
    toD1Statement(
      c.db,
      new QueryBuilder()
        .select({
          item_id: entries.itemId,
          location_id: entries.locationId,
          quantity: sql<number>`sum(${entries.quantity})`.as("quantity"),
        })
        .from(entries)
        .where(
          and(
            inArray(entries.itemId, [...new Set(query.item_ids)]),
            lte(entries.effectiveOn, query.as_of),
          ),
        )
        .groupBy(entries.itemId, entries.locationId)
        .having(sql`sum(${entries.quantity}) != 0`)
        .orderBy(asc(entries.itemId), asc(entries.locationId)),
    ),
    ...c.guards,
  ])
  return result?.results ?? []
}
