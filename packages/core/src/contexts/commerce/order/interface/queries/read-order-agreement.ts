import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order/orders"
import { orderRecordSchema } from "@open-base/core/commerce/order/lib/order-record"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
}>

/**
 * 確定して取り消していない受注の、合意した条件。請求など他のcontextが受注の明細を写すときに使う。
 * 取り消した受注と無い受注はnull。返す文は、版の追記と同じバッチで受注が取り消されていないことを確かめる。
 */
export class ReadOrderAgreement {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const batch2 = await this.c.env.DB.batch<{ snapshot_json?: string; revision?: number }>([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({ snapshot_json: orders.snapshotJson })
          .from(orders)
          .where(and(eq(orders.recordId, props.id), eq(orders.revision, 1))),
      ),
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({ revision: sql<number>`max(${orders.revision})`.as("revision") })
          .from(orders)
          .where(eq(orders.recordId, props.id)),
      ),
    ])

    const first = batch2[0]
    const latest = batch2[1]
    const row = first?.results[0]?.snapshot_json

    if (!row || latest?.results[0]?.revision !== 1) {
      return null
    }

    const order = orderRecordSchema.parse(JSON.parse(row))

    if (order.status !== "confirmed") {
      return null
    }

    const agreement = order.agreement

    return {
      agreement: {
        customer_id: agreement.customer_id,
        customer_revision: agreement.customer_revision,
        customer_name: agreement.customer_name,
        currency: agreement.currency,
        total_minor: agreement.total_minor,
        lines: agreement.lines.map((line) => ({
          offering_id: line.offering_id,
          offering_name: line.offering_name,
          quantity: line.quantity,
          unit_minor: line.unit_minor,
          discount_minor: line.discount_minor,
        })),
      },
      guard: batchGuard(
        this.c.env.DB,
        sql`(SELECT max(${orders.revision}) FROM ${orders} WHERE ${orders.recordId} = ${props.id}) = 1`,
      ),
    }
  }
}
