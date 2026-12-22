import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  customer: string
}>

/** 商談がその顧客のもので、見積を出せる段階か。 */
export class IsOpportunityQualified {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
   SELECT json_extract(snapshot_json,'$.stage') IN ('qualified','negotiating')
   AND json_extract(snapshot_json,'$.customer_id')=${props.customer}
   FROM ${opportunities} WHERE record_id=${props.id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}
