import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  journalAccountRevisions as accounts,
  journalLines as lines,
} from "@open-base/core/database/schema/accounting/journal"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  project_id: z.string(),
  revenue_minor: z.number(),
  expense_minor: z.number(),
})

type Props = Readonly<{ projectIds: readonly string[] }>

/** 計上した仕訳のうち案件を指す行の、案件ごとの収益と費用の合計（円）。資産と負債の行、下書きは数えない。 */
export class ReadProjectPostedTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT l.project_id,
          sum(CASE WHEN a.category = 'revenue' THEN CASE l.side WHEN 'credit' THEN l.amount_minor ELSE -l.amount_minor END ELSE 0 END) AS revenue_minor,
          sum(CASE WHEN a.category = 'expense' THEN CASE l.side WHEN 'debit' THEN l.amount_minor ELSE -l.amount_minor END ELSE 0 END) AS expense_minor
        FROM ${lines} l
        JOIN (SELECT DISTINCT json_extract(snapshot_json, '$.code') AS code, json_extract(snapshot_json, '$.category') AS category
          FROM ${accounts} current
          WHERE revision = (SELECT max(revision) FROM ${accounts} WHERE record_id = current.record_id)
            AND json_extract(snapshot_json, '$.status') = 'active') a ON a.code = l.journal_account_code
        WHERE l.project_id IN (SELECT value FROM json_each(${JSON.stringify(props.projectIds)})) GROUP BY l.project_id`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}
