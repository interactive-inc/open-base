import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions } from "@open-base/core/database/schema/commerce/order/orders"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  opportunityId: string
}>

/** 受注のどれかの版が、その商談を指しているか。 */
export class IsOpportunityReferencedByOrders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${orderCatalogRevisions}
      WHERE json_extract(${orderCatalogRevisions.snapshotJson}, '$.agreement.opportunity_id') = ${props.opportunityId})`,
    )
  }
}
