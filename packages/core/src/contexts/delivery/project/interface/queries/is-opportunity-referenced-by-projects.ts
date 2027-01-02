import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  opportunityId: string
}>

/** 案件のどれかの版が商談を指しているか。 */
export class IsOpportunityReferencedByProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${projectRevisions}
      WHERE json_extract(${projectRevisions.snapshotJson}, '$.opportunity_id') = ${props.opportunityId})`,
    )
  }
}
