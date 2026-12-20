import { sql } from "drizzle-orm"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 商品・サービスを消すときに、削除と同じバッチで見積の明細の参照を検査する。見積は追記だけの記録なので、どの版の明細も
 * 商品を指していなければ通し、一つでも指していれば全体を取り消す。
 */
export function requireOfferingUnreferenced(db: D1Database, offeringId: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (SELECT 1 FROM ${quotations}, json_each(${quotations.snapshotJson}, '$.lines') line
      WHERE json_extract(line.value, '$.offering_id') = ${offeringId})`,
  )
}
