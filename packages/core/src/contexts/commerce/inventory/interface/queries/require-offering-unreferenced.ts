import { sql } from "drizzle-orm"
import { inventoryItemRevisions as items } from "@open-base/core/database/schema/commerce/inventory/inventory"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 商品・サービスを消すときに、削除と同じバッチで在庫の品目の参照を検査する。品目のどの版も商品を指していなければ通し、
 * 一つでも指していれば全体を取り消す。
 */
export function requireOfferingUnreferenced(db: D1Database, offeringId: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (SELECT 1 FROM ${items}
      WHERE json_extract(${items.snapshotJson}, '$.offering.id') = ${offeringId})`,
  )
}
