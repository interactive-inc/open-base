import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order/orders"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
}>

/** 受注が記録されていて、取り消されていないか。 */
export class IsOrderConfirmed {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(SELECT json_extract(snapshot_json, '$.status') = 'confirmed'
      FROM ${orders} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1) IS 1`,
    )
  }
}
