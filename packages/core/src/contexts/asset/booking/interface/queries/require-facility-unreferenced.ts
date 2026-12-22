import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions as bookings } from "@open-base/core/database/schema/asset/booking/bookings"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  facilityId: string
}>

/**
 * 施設を消すときに、削除と同じバッチで予約の参照を検査する。予約のどの版も施設を指していなければ通し、取り消した予約や
 * 終わった予約でも一つでも指していれば全体を取り消す。予約を先に消してから施設を消す。
 */
export class RequireFacilityUnreferenced {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${bookings}
      WHERE json_extract(${bookings.snapshotJson}, '$.facility_id') = ${props.facilityId})`,
    )
  }
}
