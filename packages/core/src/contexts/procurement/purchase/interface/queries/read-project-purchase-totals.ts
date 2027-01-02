import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { purchaseLines as lines } from "@open-base/core/database/schema/procurement/purchase"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  project_id: z.string(),
  currency: z.string(),
  requested_minor: z.number(),
  ordered_minor: z.number(),
  accepted_minor: z.number(),
})

type Props = Readonly<{ projectIds: readonly string[] }>

/** 案件が負担する購買の明細を、案件と通貨ごとに合計する。発注した額と、検査に合格した分の額を分けて返し、依頼中の額は別にする。取り消した購買は数えない。 */
export class ReadProjectPurchaseTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT project_id, currency,
          sum(CASE status WHEN 'requested' THEN amount_minor ELSE 0 END) AS requested_minor,
          sum(CASE status WHEN 'requested' THEN 0 ELSE amount_minor END) AS ordered_minor,
          sum(accepted_quantity * unit_minor) AS accepted_minor
        FROM ${lines} WHERE project_id IN (SELECT value FROM json_each(${JSON.stringify(props.projectIds)})) AND status != 'cancelled'
        GROUP BY project_id, currency ORDER BY project_id, currency`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
