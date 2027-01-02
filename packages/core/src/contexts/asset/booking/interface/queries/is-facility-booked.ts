import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions as bookings } from "@open-base/core/database/schema/asset/booking"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  now: Date
}>

/** 施設に、最新の版が予約中でまだ終わっていない予約があるか。 */
export class IsFacilityBooked {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const condition = sql`EXISTS (
 SELECT 1 FROM ${bookings} b WHERE json_extract(b.snapshot_json,'$.facility_id')=${props.id}
 AND b.revision=(SELECT max(c.revision) FROM ${bookings} c WHERE c.record_id=b.record_id)
 AND json_extract(b.snapshot_json,'$.status')='reserved'
 AND json_extract(b.snapshot_json,'$.ends_at')>${props.now.toISOString()})`

    return {
      booked: await checkCondition(this.c.env.DB, condition),
      guard: batchGuard(this.c.env.DB, sql`NOT (${condition})`),
    }
  }
}
