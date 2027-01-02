import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { orderLines as lines } from "@open-base/core/database/schema/commerce/order"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  order_id: z.string(),
  line_no: z.number(),
  status: z.string(),
  currency: z.string(),
  quantity: z.number(),
  amount_minor: z.number(),
})

type Props = Readonly<{ orderIds: readonly string[] }>

/** 渡した受注の全ての明細の、数量と値引き後の額。取り消した受注も状態とともに返し、無い受注は返さない。 */
export class ReadOrderLineAmounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT order_id, line_no, status, currency, quantity, amount_minor FROM ${lines}
        WHERE order_id IN (SELECT value FROM json_each(${JSON.stringify(props.orderIds)}))`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
