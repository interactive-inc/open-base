import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { orderCatalogRevisions as orders } from "@open-base/core/database/schema/commerce/order"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 保存した版のうち、合意した条件を渡すために読む項目。 */
const rowSchema = z.object({
  status: z.enum(["confirmed", "cancelled"]),
  agreement: z.object({
    customer_id: z.uuid(),
    customer_revision: z.number().int().min(1),
    customer_name: z.string().min(1),
    currency: z.string().regex(/^[A-Z]{3}$/),
    total_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    lines: z
      .array(
        z.object({
          offering_id: z.uuid(),
          offering_name: z.string().min(1),
          quantity: z.number().int().positive(),
          unit_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
          discount_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        }),
      )
      .min(1),
  }),
})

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

    const order = rowSchema.parse(JSON.parse(row))

    if (order.status !== "confirmed") {
      return null
    }

    return {
      agreement: {
        customer_id: order.agreement.customer_id,
        customer_revision: order.agreement.customer_revision,
        customer_name: order.agreement.customer_name,
        currency: order.agreement.currency,
        total_minor: order.agreement.total_minor,
        lines: order.agreement.lines.map((line) => ({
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
