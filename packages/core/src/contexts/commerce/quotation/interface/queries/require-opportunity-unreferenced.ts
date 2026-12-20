import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 商談を消すときに、削除と同じバッチで見積の参照を検査する。見積のどの版も商談を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export function requireOpportunityUnreferenced(db: D1Database, opportunityId: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (SELECT 1 FROM ${quotationCatalogRevisions}
      WHERE json_extract(${quotationCatalogRevisions.snapshotJson}, '$.opportunity_id') = ${opportunityId})`,
  )
}
