import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order/orders"
import { orderSnapshotSchema } from "@open-base/core/commerce/order/domain/entities/order.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export class ReadConfirmedOrder {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(id: string, lineNumber: number) {
    const row = await toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: orders.snapshotJson })
        .from(orders)
        .where(and(eq(orders.recordId, id), eq(orders.revision, 1))),
    ).first<string>("snapshot_json")
    if (!row) return null
    const order = orderSnapshotSchema.parse(JSON.parse(row))
    if (order.status !== "confirmed") return null
    const guard = batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${orders.revision}) FROM ${orders} WHERE ${orders.recordId}=${id})=1`,
    )
    const line = order.agreement.lines[lineNumber - 1]
    return line
      ? {
          customerId: order.agreement.customer_id,
          offeringId: line.offering_id,
          quantity: line.quantity,
          guard,
        }
      : null
  }
}
