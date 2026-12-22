import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order/orders"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  offeringId: string
}>

/** 受注のどれかの版が、その商品・サービスを指しているか。 */
export class IsOfferingReferencedByOrders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${orders}, json_each(${orders.snapshotJson}, '$.agreement.lines') line
      WHERE json_extract(line.value, '$.offering_id') = ${props.offeringId})`,
    )
  }
}
