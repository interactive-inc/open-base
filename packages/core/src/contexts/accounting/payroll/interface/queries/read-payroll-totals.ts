import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { payrollResultRevisions as results } from "@open-base/core/database/schema/accounting/payroll"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  month: z.string(),
  kind: z.enum(["salary", "bonus", "other"]),
  results: z.number(),
  gross_yen: z.number(),
  deductions_yen: z.number(),
  net_yen: z.number(),
  employer_costs_yen: z.number(),
})

const countedSchema = z.object({ id: z.string(), revision: z.number() })

type Props = Readonly<{
  /** 支給した月の範囲。両端を含む。 */
  from: string
  to: string
}>

/**
 * 支給した月と種類ごとの、件数、支給、控除、差引、会社の負担の合計。取り消した結果は数えない。数えた結果の識別子と版を
 * 監査に残す。
 */
export class ReadPayrollTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const paid = sql`json_extract(current.snapshot_json, '$.paid_on')`

    const scope = sql`current.revision = (SELECT max(revision) FROM ${results} WHERE record_id = current.record_id)
      AND json_extract(current.snapshot_json, '$.status') = 'recorded'
      AND ${paid} >= ${`${props.from}-01`} AND ${paid} <= ${`${props.to}-31`}`

    const batch = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT substr(${paid}, 1, 7) AS month, json_extract(current.snapshot_json, '$.kind') AS kind,
            count(*) AS results,
            sum(json_extract(current.snapshot_json, '$.gross_yen')) AS gross_yen,
            sum(json_extract(current.snapshot_json, '$.deductions_yen')) AS deductions_yen,
            sum(json_extract(current.snapshot_json, '$.net_yen')) AS net_yen,
            sum((SELECT coalesce(sum(json_extract(cost.value, '$.amount_yen')), 0)
              FROM json_each(current.snapshot_json, '$.employer_costs') cost)) AS employer_costs_yen
          FROM ${results} current WHERE ${scope} GROUP BY 1, 2 ORDER BY 1, 2`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id, current.revision FROM ${results} current WHERE ${scope}`,
      ),
    ])

    await this.c.var.revisions.access.disclose(
      "payroll_result",
      (batch[1]?.results ?? []).map((row) => countedSchema.parse(row)),
    )

    return (batch[0]?.results ?? []).map((row) => rowSchema.parse(row))
  }
}
