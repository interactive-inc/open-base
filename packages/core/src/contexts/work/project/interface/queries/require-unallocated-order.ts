import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

export function requireUnallocatedOrder(db: D1Database, id: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (
   SELECT 1 FROM project_current WHERE json_extract(snapshot_json,'$.allocation.order_id')=${id}
    AND json_extract(snapshot_json,'$.status') <> 'cancelled'
 )`,
  )
}
