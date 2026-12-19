import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

export function requireOpenOpportunity(db: D1Database, id: string) {
  return batchGuard(
    db,
    sql`(
   SELECT json_extract(snapshot_json,'$.stage') FROM ${opportunities}
   WHERE record_id=${id} ORDER BY revision DESC LIMIT 1
 ) IN ('lead','qualified','negotiating')`,
  )
}
