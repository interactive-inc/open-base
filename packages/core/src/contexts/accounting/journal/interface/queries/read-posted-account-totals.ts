import { UnprocessableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  journalAccountRevisions as accounts,
  journalLines as lines,
  journalPeriodRevisions as periods,
  journalPostings as postings,
} from "@open-base/core/database/schema/accounting/journal/journals"
import { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"
import {
  toYen,
  toJournalAccountHead,
} from "@open-base/core/accounting/journal/interface/queries/utils"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const monthSchema = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

type Props = Readonly<{ accountIds: readonly string[]; months: readonly string[] }>

export class ReadPostedAccountTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 勘定科目と月ごとの、計上した仕訳の明細の借方と貸方の合計を返す。下書きと取り消した下書きは含めず、取消の仕訳は
   * 計上した仕訳として足す。取り消した科目は計上した明細を持たないので合計を返さない。科目の最新の版、指定の月のうち
   * 締めてある月、最後に計上した仕訳の番号も、同じ一度の読み取りで返す。仕訳には組織の軸が無いので、会社全体の合計に
   * なる。読んだ科目の版は監査に残す。識別子と月の一覧は一つのJSONの値で束縛し、件数によらず束縛の数は増えない。
   */
  async execute(props: Props) {
    const ids = [...new Set(props.accountIds)]
    const months = [...new Set(props.months.map((month) => monthSchema.parse(month)))].sort()
    const from = `${months[0] ?? "1900-01"}-01`
    const to = `${months[months.length - 1] ?? "1900-01"}-31`

    const active = sql`SELECT a.record_id, json_extract(a.snapshot_json, '$.code') AS code FROM ${accounts} a
    WHERE a.record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
      AND a.revision = (SELECT max(head.revision) FROM ${accounts} head WHERE head.record_id = a.record_id)
      AND json_extract(a.snapshot_json, '$.status') = 'active'`

    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      new ReadJournalAccounts(this.c).statement(ids),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT account.record_id AS account_id, substr(l.entry_date, 1, 7) AS month,
          CAST(coalesce(sum(CASE l.side WHEN 'debit' THEN l.amount_minor END), 0) AS TEXT) AS debit,
          CAST(coalesce(sum(CASE l.side WHEN 'credit' THEN l.amount_minor END), 0) AS TEXT) AS credit
        FROM ${lines} l JOIN (${active}) account ON account.code = l.journal_account_code
        WHERE l.entry_date >= ${from} AND l.entry_date <= ${to}
          AND substr(l.entry_date, 1, 7) IN (SELECT value FROM json_each(${JSON.stringify(months)}))
        GROUP BY account.record_id, substr(l.entry_date, 1, 7)
        ORDER BY account.record_id, month`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(p.snapshot_json, '$.period.month') AS month FROM ${periods} p
        WHERE json_extract(p.snapshot_json, '$.period_key') IN (
            SELECT 'month:' || value FROM json_each(${JSON.stringify(months)})
          )
          AND p.revision = (SELECT max(head.revision) FROM ${periods} head WHERE head.record_id = p.record_id)
          AND json_extract(p.snapshot_json, '$.status') = 'closed'
        ORDER BY month`,
      ),
      toD1Statement(this.c.env.DB, sql`SELECT max(${postings.number}) AS number FROM ${postings}`),
    ])

    const heads = batch2[0]
    const sums = batch2[1]
    const closed = batch2[2]
    const last = batch2[3]
    const totals = []

    for (const row of sums?.results ?? []) {
      const debit = toYen(row.debit)
      const credit = toYen(row.credit)

      if (debit === null || credit === null) {
        return new UnprocessableError("journal_amount_out_of_range")
      }

      totals.push({
        account_id: z.string().parse(row.account_id),
        month: monthSchema.parse(row.month),
        debit_yen: debit,
        credit_yen: credit,
      })
    }

    const found = (heads?.results ?? []).map((row) =>
      toJournalAccountHead(
        z
          .object({ id: z.string(), revision: z.number().int(), snapshot_json: z.string() })
          .parse(row),
      ),
    )

    await this.c.var.revisions.access.disclose(
      "journal_account",
      found.map((account) => ({ id: account.id, revision: account.revision })),
    )

    return {
      accounts: found,
      closed_months: (closed?.results ?? []).map((row) => monthSchema.parse(row.month)),
      totals,
      last_posting_number: z
        .number()
        .int()
        .positive()
        .nullable()
        .parse(last?.results[0]?.number ?? null),
    }
  }
}
