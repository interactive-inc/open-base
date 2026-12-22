import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
}>

/** 商談があり、失注も取消もしていないか。 */
export class IsOpportunityOpen {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
   SELECT json_extract(snapshot_json,'$.stage') FROM ${opportunities}
   WHERE record_id=${props.id} ORDER BY revision DESC LIMIT 1
 ) IN ('lead','qualified','negotiating')`,
    )
  }
}
