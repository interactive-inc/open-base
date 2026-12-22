import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/work/project/projects"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 案件のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${projectRevisions}
      WHERE json_extract(${projectRevisions.snapshotJson}, '$.customer_id') = ${props.counterpartyId})`,
    )
  }
}
