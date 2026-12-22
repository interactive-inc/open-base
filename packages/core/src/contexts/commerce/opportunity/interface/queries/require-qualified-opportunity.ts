import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity/opportunities"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
  customer: string
}>

export class RequireQualifiedOpportunity {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(
   SELECT json_extract(snapshot_json,'$.stage') IN ('qualified','negotiating')
   AND json_extract(snapshot_json,'$.customer_id')=${props.customer}
   FROM ${opportunities} WHERE record_id=${props.id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}
