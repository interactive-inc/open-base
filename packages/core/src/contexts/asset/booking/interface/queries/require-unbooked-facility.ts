import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions as bookings } from "@open-base/core/database/schema/asset/booking/bookings"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
  now: Date
}>

/** 施設に、最新の版が予約中でまだ終わっていない予約が無いことを、施設の保存と同じバッチで確かめる。 */
export class RequireUnbookedFacility {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (
 SELECT 1 FROM ${bookings} b WHERE json_extract(b.snapshot_json,'$.facility_id')=${props.id}
 AND b.revision=(SELECT max(c.revision) FROM ${bookings} c WHERE c.record_id=b.record_id)
 AND json_extract(b.snapshot_json,'$.status')='reserved'
 AND json_extract(b.snapshot_json,'$.ends_at')>${props.now.toISOString()})`,
    )
  }
}
