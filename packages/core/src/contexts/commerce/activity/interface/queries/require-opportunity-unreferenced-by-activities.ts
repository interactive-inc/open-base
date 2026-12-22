import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { activityCatalogRevisions } from "@open-base/core/database/schema/commerce/activity/activities"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  opportunityId: string
}>

/**
 * 商談を消すときに、削除と同じバッチで営業活動の参照を検査する。営業活動のどの版も商談を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export class RequireOpportunityUnreferencedByActivities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${activityCatalogRevisions}
      WHERE json_extract(${activityCatalogRevisions.snapshotJson}, '$.opportunity_id') = ${props.opportunityId})`,
    )
  }
}
