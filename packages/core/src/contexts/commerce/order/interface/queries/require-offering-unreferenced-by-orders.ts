import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order/orders"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  offeringId: string
}>

/**
 * 商品・サービスを消すときに、削除と同じバッチで受注の合意した明細の参照を検査する。受注は追記だけの記録なので、どの版の
 * 明細も商品を指していなければ通し、一つでも指していれば全体を取り消す。
 */
export class RequireOfferingUnreferencedByOrders {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${orders}, json_each(${orders.snapshotJson}, '$.agreement.lines') line
      WHERE json_extract(line.value, '$.offering_id') = ${props.offeringId})`,
    )
  }
}
