import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions } from "@open-base/core/database/schema/commerce/order/orders"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  opportunityId: string
}>

/**
 * 商談を消すときに、削除と同じバッチで受注の参照を検査する。受注のどの版も商談を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export class RequireOpportunityUnreferencedByOrders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${orderCatalogRevisions}
      WHERE json_extract(${orderCatalogRevisions.snapshotJson}, '$.agreement.opportunity_id') = ${props.opportunityId})`,
    )
  }
}
