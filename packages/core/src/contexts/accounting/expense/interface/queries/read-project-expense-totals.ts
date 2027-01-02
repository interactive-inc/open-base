import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { expenseLines as lines } from "@open-base/core/database/schema/accounting/expense"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  project_id: z.string(),
  approved_minor: z.number(),
  draft_minor: z.number(),
})

type Props = Readonly<{ projectIds: readonly string[] }>

/** 案件が負担する経費の明細の、案件ごとの税込の合計。承認した額と、承認の前の下書きの額を分けて返す。取り消した経費と取り下げた経費は数えない。 */
export class ReadProjectExpenseTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT project_id,
          sum(CASE WHEN status IN ('approved', 'reimbursed') THEN amount_minor ELSE 0 END) AS approved_minor,
          sum(CASE status WHEN 'draft' THEN amount_minor ELSE 0 END) AS draft_minor
        FROM ${lines} WHERE project_id IN (SELECT value FROM json_each(${JSON.stringify(props.projectIds)}))
        GROUP BY project_id ORDER BY project_id`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
