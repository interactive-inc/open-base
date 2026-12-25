import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ personId: string }>

/** 社外の人物が、商談のどれかの版の関係者か。 */
export class IsPersonReferencedByOpportunities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${opportunities}, json_each(${opportunities.snapshotJson}, '$.stakeholders') stakeholder
      WHERE json_extract(stakeholder.value, '$.person_id') = ${props.personId})`,
    )
  }
}
