import { sql } from "drizzle-orm"
import { bookingCatalogRevisions as bookings } from "@open-base/core/database/schema/asset/booking/bookings"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

export function requireUnbookedFacility(db: D1Database, id: string, now: Date) {
  return batchGuard(
    db,
    sql`NOT EXISTS (
 SELECT 1 FROM ${bookings} b WHERE json_extract(b.snapshot_json,'$.facility_id')=${id} AND b.revision=1
 AND json_extract(b.snapshot_json,'$.ends_at')>${now.toISOString()}
 AND NOT EXISTS(SELECT 1 FROM ${bookings} c WHERE c.record_id=b.record_id AND c.revision=2))`,
  )
}
