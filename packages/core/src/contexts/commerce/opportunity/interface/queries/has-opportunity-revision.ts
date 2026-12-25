import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ id: string; revision: number }>

/** 商談のその版が記録されているか。商談の内容は返さない。 */
export class HasOpportunityRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${opportunities}
      WHERE ${opportunities.recordId} = ${props.id} AND ${opportunities.revision} = ${props.revision})`,
    )
  }
}
