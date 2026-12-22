import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { targetSnapshotRevisions as snapshots } from "@open-base/core/database/schema/commerce/target/targets"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  opportunityId: string
}>

/** 営業目標の見込みの写しのどれかの版が、その商談を指しているか。 */
export class IsOpportunityReferencedByTargetSnapshots {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${snapshots}, json_each(${snapshots.snapshotJson}, '$.outlook.forecast.lines') line
      WHERE json_extract(line.value, '$.opportunity_id') = ${props.opportunityId})
    OR EXISTS (SELECT 1 FROM ${snapshots}, json_each(${snapshots.snapshotJson}, '$.outlook.actual.orders') line
      WHERE json_extract(line.value, '$.opportunity_id') = ${props.opportunityId})`,
    )
  }
}
