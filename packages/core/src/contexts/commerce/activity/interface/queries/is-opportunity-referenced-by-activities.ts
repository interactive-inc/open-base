import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { activityCatalogRevisions } from "@open-base/core/database/schema/commerce/activity/activities"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  opportunityId: string
}>

/** 営業活動のどれかの版が、その商談を指しているか。 */
export class IsOpportunityReferencedByActivities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${activityCatalogRevisions}
      WHERE json_extract(${activityCatalogRevisions.snapshotJson}, '$.opportunity_id') = ${props.opportunityId})`,
    )
  }
}
