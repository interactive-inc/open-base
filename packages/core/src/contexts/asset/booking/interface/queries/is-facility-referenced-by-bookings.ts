import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions as bookings } from "@open-base/core/database/schema/asset/booking"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  facilityId: string
}>

/** 予約のどれかの版が、その施設を指しているか。取り消した予約や終わった予約も数える。 */
export class IsFacilityReferencedByBookings {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const condition = sql`EXISTS (SELECT 1 FROM ${bookings}
      WHERE json_extract(${bookings.snapshotJson}, '$.facility_id') = ${props.facilityId})`

    return {
      referenced: await checkCondition(this.c.env.DB, condition),
      guard: batchGuard(this.c.env.DB, sql`NOT (${condition})`),
    }
  }
}
