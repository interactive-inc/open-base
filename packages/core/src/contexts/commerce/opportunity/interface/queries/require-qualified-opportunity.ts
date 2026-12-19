import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

export function requireQualifiedOpportunity(db: D1Database, id: string, customer: string) {
  return batchGuard(
    db,
    sql`(
   SELECT json_extract(snapshot_json,'$.stage') IN ('qualified','negotiating')
   AND json_extract(snapshot_json,'$.customer_id')=${customer}
   FROM ${opportunities} WHERE record_id=${id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
  )
}
