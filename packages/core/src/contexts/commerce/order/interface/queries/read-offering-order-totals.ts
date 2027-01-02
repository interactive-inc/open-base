import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { orderLines as lines } from "@open-base/core/database/schema/commerce/order"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  offering_id: z.string(),
  currency: z.string(),
  quantity: z.number(),
  amount_minor: z.number(),
})

type Props = Readonly<{ offeringIds: readonly string[]; from: string; until: string }>

/** 期間に受けた注文の、商品と通貨ごとの数量と値引き後の額。取り消した受注は数えない。期間は最初の版を記録した時刻で、`from` を含み `until` を含まない。 */
export class ReadOfferingOrderTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT offering_id, currency, sum(quantity) AS quantity, sum(amount_minor) AS amount_minor FROM ${lines}
        WHERE offering_id IN (SELECT value FROM json_each(${JSON.stringify(props.offeringIds)}))
          AND status = 'confirmed' AND ordered_at >= ${props.from} AND ordered_at < ${props.until}
        GROUP BY offering_id, currency ORDER BY offering_id, currency`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
