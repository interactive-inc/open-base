import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 商談のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByOpportunities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${opportunityCatalogRevisions}
      WHERE json_extract(${opportunityCatalogRevisions.snapshotJson}, '$.customer_id') = ${props.counterpartyId})`,
    )
  }
}
