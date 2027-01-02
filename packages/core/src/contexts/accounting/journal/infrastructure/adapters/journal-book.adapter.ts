import { ReadTaxGroupTotals } from "@open-base/core/accounting/tax/interface/queries/read-tax-group-totals"
import { FinancialStatementsService } from "@open-base/core/accounting/journal/domain/services/financial-statements.service"
import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import { sql, type SQL } from "drizzle-orm"
import {
  journalAccountRevisions as accounts,
  journalEntryRevisions as entries,
  journalLines as lines,
  journalPostings as postings,
} from "@open-base/core/database/schema/accounting/journal"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"
import { JournalSumValue } from "@open-base/core/accounting/journal/domain/values/journal-sum.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type JournalLedgerQuery = Readonly<{
  account_code: string
  sub_account_code?: string
  counterparty_id?: string
  from: string
  to: string
  offset: number
  limit: number
}>

type JournalTrialBalanceQuery = Readonly<{
  from: string
  to: string
  tax_groups?: "1" | undefined
  organization_id?: string | undefined
  statements?: "1" | undefined
  transfer_to?: string | undefined
}>

type AccountRow = { record_id: string; revision: number; snapshot_json: string }
type LedgerRow = {
  entry_id: string
  entry_number: number
  entry_revision: number
  line_no: number
  entry_date: string
  side: "debit" | "credit"
  amount_minor: number
  sub_account_code: string | null
  counterparty_id: string | null
  description: string
  memo: string | null
  counter_codes: string
  running: string
}

/**
 * 総勘定元帳、補助簿、試算表。計上した仕訳の明細だけから集計し、下書きは含めない。残高は科目の
 * 区分が残高を持つ側を正にする。読んだ仕訳と科目の版は監査に残す。
 */
export class JournalBookAdapter {
  /** 借方を正、貸方を負にした明細の金額。明細の表には別名 `l` を付ける。 */
  private static readonly signed = sql`CASE l.side WHEN 'debit' THEN l.amount_minor ELSE -l.amount_minor END`

  constructor(private readonly c: Context) {}

  /**
   * 一つの科目の元帳。補助科目か取引先を指定すると補助簿になる。期首の残高は `from` より前の
   * 明細の合計で、残高は計上の順に足し上げる。相手の科目は反対の側の科目の番号を返す。
   */
  async ledger(query: JournalLedgerQuery) {
    const filters: SQL[] = [
      sql`l.journal_account_code = ${query.account_code}`,
      ...(query.sub_account_code === undefined
        ? []
        : [sql`l.sub_account_code = ${query.sub_account_code}`]),
      ...(query.counterparty_id === undefined
        ? []
        : [sql`l.counterparty_id = ${query.counterparty_id}`]),
    ]

    const where = sql.join(filters, sql` AND `)

    const batch2 = await this.c.env.DB.batch([
      this.latestAccounts(query.account_code),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CAST(coalesce(sum(${JournalBookAdapter.signed}), 0) AS TEXT) AS net
          FROM ${lines} l WHERE ${where} AND l.entry_date < ${query.from}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT
            CAST(coalesce(sum(CASE l.side WHEN 'debit' THEN l.amount_minor END), 0) AS TEXT) AS debit,
            CAST(coalesce(sum(CASE l.side WHEN 'credit' THEN l.amount_minor END), 0) AS TEXT) AS credit
          FROM ${lines} l WHERE ${where} AND l.entry_date >= ${query.from} AND l.entry_date <= ${query.to}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM (
          SELECT l.entry_id, p.number AS entry_number, p.revision AS entry_revision, l.line_no,
            l.entry_date, l.side, l.amount_minor, l.sub_account_code, l.counterparty_id,
            json_extract(r.snapshot_json, '$.description') AS description,
            json_extract(r.snapshot_json, '$.lines[' || (l.line_no - 1) || '].memo') AS memo,
            (SELECT json_group_array(DISTINCT o.journal_account_code) FROM ${lines} o
              WHERE o.entry_id = l.entry_id AND o.side != l.side) AS counter_codes,
            CAST(sum(${JournalBookAdapter.signed}) OVER (ORDER BY l.entry_date, p.number, l.line_no
              ROWS UNBOUNDED PRECEDING) AS TEXT) AS running
          FROM ${lines} l
          JOIN ${postings} p ON p.entry_id = l.entry_id
          JOIN ${entries} r ON r.record_id = p.entry_id AND r.revision = p.revision
          WHERE ${where} AND l.entry_date >= ${query.from} AND l.entry_date <= ${query.to}
        ) ORDER BY entry_date, entry_number, line_no LIMIT ${query.limit} OFFSET ${query.offset}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const account = batch2[0]
    const opening = batch2[1]
    const totals = batch2[2]
    const rows = batch2[3]
    const found = (account?.results as AccountRow[] | undefined)?.[0]

    if (!found) {
      return new NotFoundError("journal_account_not_found")
    }

    const snapshot = new AccountChangeValue(JSON.parse(found.snapshot_json))
    const normal = snapshot.normalSide
    const sign = normal === "debit" ? 1 : -1
    const sums = (totals?.results as { debit: string; credit: string }[] | undefined)?.[0]

    const base = new JournalSumValue({
      text: (opening?.results as { net: string }[] | undefined)?.[0]?.net ?? "0",
    }).minor

    const debit = new JournalSumValue({ text: sums?.debit ?? "0" }).minor
    const credit = new JournalSumValue({ text: sums?.credit ?? "0" }).minor
    const listed = (rows?.results ?? []) as LedgerRow[]
    const running = listed.map((row) => new JournalSumValue({ text: row.running }).minor)

    if (base === null || debit === null || credit === null || running.includes(null)) {
      return new UnprocessableError("journal_amount_out_of_range")
    }

    const unique = new Map(listed.map((row) => [row.entry_id, row.entry_revision]))

    await this.c.var.revisions.access.disclose(
      "journal_entry",
      [...unique].map((entry) => ({ id: entry[0], revision: entry[1] })),
    )

    return {
      account: {
        id: found.record_id,
        revision: found.revision,
        code: snapshot.code,
        name: snapshot.name,
        category: snapshot.category,
        normal_side: normal,
        status: snapshot.status,
      },
      from: query.from,
      to: query.to,
      opening_minor: sign * base,
      debit_minor: debit,
      credit_minor: credit,
      closing_minor: sign * (base + debit - credit),
      rows: listed.map((row, index) => ({
        entry_id: row.entry_id,
        entry_number: row.entry_number,
        entry_revision: row.entry_revision,
        line_no: row.line_no,
        entry_date: row.entry_date,
        description: row.description,
        memo: row.memo,
        sub_account_code: row.sub_account_code,
        counterparty_id: row.counterparty_id,
        counter_account_codes: JSON.parse(row.counter_codes) as string[],
        debit_minor: row.side === "debit" ? row.amount_minor : null,
        credit_minor: row.side === "credit" ? row.amount_minor : null,
        balance_minor: sign * (base + (running[index] ?? 0)),
      })),
      next_offset: listed.length === query.limit ? query.offset + query.limit : null,
    }
  }

  /**
   * 期間の試算表。科目ごとに期首の残高、期間の借方と貸方、期末の残高を返す。指定があれば同じ時点の計算書と振替案も返す。
   */
  async trialBalance(query: JournalTrialBalanceQuery) {
    if (query.organization_id && query.transfer_to) {
      return new ConflictError("journal_transfer_requires_company")
    }

    const organization = query.organization_id
      ? sql`AND l.organization_id = ${query.organization_id}`
      : sql``

    const reporting = Boolean(query.statements || query.transfer_to)

    const batch2 = await this.c.env.DB.batch([
      this.latestAccounts(),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT l.journal_account_code AS account_code,
            CAST(coalesce(sum(CASE WHEN l.entry_date < ${query.from} THEN ${JournalBookAdapter.signed} END), 0) AS TEXT) AS opening,
            CAST(coalesce(sum(CASE WHEN l.entry_date >= ${query.from} AND l.side = 'debit' THEN l.amount_minor END), 0) AS TEXT) AS debit,
            CAST(coalesce(sum(CASE WHEN l.entry_date >= ${query.from} AND l.side = 'credit' THEN l.amount_minor END), 0) AS TEXT) AS credit
          ${reporting ? sql`, CAST(coalesce(sum(CASE WHEN l.entry_date >= ${query.from} AND json_type(e.snapshot_json,'$.fiscal_transfer') IS NULL THEN ${JournalBookAdapter.signed} END),0) AS TEXT) AS movement` : sql``}
          FROM ${lines} l
          ${reporting ? sql`JOIN ${postings} p ON p.entry_id=l.entry_id JOIN ${entries} e ON e.record_id=p.entry_id AND e.revision=p.revision` : sql``}
          WHERE l.entry_date <= ${query.to} ${organization}
          GROUP BY l.journal_account_code ORDER BY l.journal_account_code`,
      ),
      ...(query.transfer_to
        ? [
            toD1Statement(
              this.c.env.DB,
              sql`SELECT coalesce(max(${postings.number}),0) AS last_number FROM ${postings} WHERE ${postings.entryDate}<=${query.to}`,
            ),
          ]
        : []),
      ...(query.tax_groups ? [this.taxGroups(query)] : []),
      ...(query.tax_groups && query.organization_id
        ? [this.sharedTaxEntries({ ...query, organization_id: query.organization_id })]
        : []),
      ...this.c.var.revisions.access.guards,
    ])

    // 部門を指定したときは振替案を返さないので、税率ごとの合計のすぐ次に並ぶ。
    if (
      query.tax_groups &&
      query.organization_id &&
      z.object({ shared: z.number() }).parse(batch2[3]?.results[0]).shared > 0
    ) {
      return new ConflictError("journal_tax_groups_shared")
    }

    const groups = query.tax_groups
      ? new ReadTaxGroupTotals(this.c).totals(batch2[query.transfer_to ? 3 : 2]?.results ?? [])
      : null

    if (groups instanceof ApplicationError) {
      return groups
    }

    const chart = batch2[0]
    const sums = batch2[1]

    const byCode = new Map(
      ((chart?.results ?? []) as AccountRow[]).map((row) => {
        const snapshot = new AccountChangeValue(JSON.parse(row.snapshot_json))

        return [snapshot.code, { row, snapshot }]
      }),
    )

    const rows = (sums?.results ?? []) as {
      account_code: string
      opening: string
      movement?: string
      debit: string
      credit: string
    }[]

    const listed = []
    let net = 0n
    let debitTotal = 0n
    let creditTotal = 0n

    for (const row of rows) {
      const account = byCode.get(row.account_code)
      const opening = new JournalSumValue({ text: row.opening }).minor
      const debit = new JournalSumValue({ text: row.debit }).minor
      const credit = new JournalSumValue({ text: row.credit }).minor

      if (!account || opening === null || debit === null || credit === null) {
        return new UnprocessableError("journal_amount_out_of_range")
      }

      const normal = account.snapshot.normalSide
      const sign = normal === "debit" ? 1 : -1

      const closing = new JournalSumValue({
        text: String(BigInt(opening) + BigInt(debit) - BigInt(credit)),
      }).minor

      if (closing === null) {
        return new UnprocessableError("journal_amount_out_of_range")
      }

      net += BigInt(opening) + BigInt(debit) - BigInt(credit)
      debitTotal += BigInt(debit)
      creditTotal += BigInt(credit)

      listed.push({
        id: account.row.record_id,
        revision: account.row.revision,
        code: account.snapshot.code,
        name: account.snapshot.name,
        category: account.snapshot.category,
        normal_side: normal,
        opening_minor: sign * opening,
        debit_minor: debit,
        credit_minor: credit,
        closing_minor: sign * closing,
        movement: BigInt(row.movement ?? 0) * BigInt(sign),
      })
    }

    const debit = new JournalSumValue({ text: String(debitTotal) }).minor
    const credit = new JournalSumValue({ text: String(creditTotal) }).minor

    if (debit === null || credit === null) {
      return new UnprocessableError("journal_amount_out_of_range")
    }

    const destination = query.transfer_to ? byCode.get(query.transfer_to) : undefined

    if (
      query.transfer_to &&
      (!destination ||
        destination.snapshot.category !== "equity" ||
        !destination.snapshot.isUsableOn(null, query.to))
    ) {
      return new ConflictError("journal_transfer_equity_invalid")
    }

    await this.c.var.revisions.access.disclose("journal_account", [
      ...(destination && !listed.some((item) => item.code === query.transfer_to)
        ? [{ id: destination.row.record_id, revision: destination.row.revision }]
        : []),
      ...listed.map((account) => ({ id: account.id, revision: account.revision })),
    ])

    const statements = reporting
      ? new FinancialStatementsService().calculate({
          from: query.from,
          to: query.to,
          rows: listed,
          equityCode: query.transfer_to,
          lastPosting: query.transfer_to
            ? z.object({ last_number: z.number().int().nonnegative() }).parse(batch2[2]?.results[0])
                .last_number
            : 0,
        })
      : null

    if (statements instanceof ApplicationError) {
      return statements
    }

    const invalid = statements?.transfer?.lines.find(
      (line) =>
        !byCode.get(line.account_code)?.snapshot.isUsableOn(line.sub_account_code, query.to),
    )

    if (invalid) {
      return new ConflictError(
        `journal_transfer_source_invalid (${invalid.account_code}, ${query.to})`,
        "journal_transfer_source_invalid",
      )
    }

    return {
      from: query.from,
      to: query.to,
      ...(groups ? { tax_groups: groups } : {}),
      ...(query.organization_id ? { organization_id: query.organization_id } : {}),
      accounts: listed.map((source) => omitKeys(source, ["id", "revision", "movement"])),
      ...(statements ? { statements } : {}),
      debit_minor: debit,
      credit_minor: credit,
      balanced: net === 0n && debitTotal === creditTotal,
    }
  }

  /** 計上日の範囲で集計する。取消は元の計上の版と貸借、税率別の端数処理を維持し、取消日に差し引く。 */
  private taxGroups(query: JournalTrialBalanceQuery) {
    const organization = query.organization_id
      ? sql`AND EXISTS (SELECT 1 FROM ${lines} l WHERE l.entry_id = source.entry_id AND l.organization_id = ${query.organization_id})`
      : sql``

    return new ReadTaxGroupTotals(this.c).statement(sql`
        SELECT sides.name AS side, g.value AS part, CASE WHEN p.reverses_entry_id IS NULL THEN 1 ELSE -1 END AS sign
        FROM ${postings} p
        JOIN ${postings} source ON source.entry_id = coalesce(p.reverses_entry_id, p.entry_id)
        JOIN ${entries} e ON e.record_id = source.entry_id AND e.revision = source.revision
        CROSS JOIN (SELECT 'debit' AS name UNION ALL SELECT 'credit') sides
        JOIN json_each(e.snapshot_json, '$.tax_result.' || sides.name || '.groups') g
        WHERE p.entry_date BETWEEN ${query.from} AND ${query.to} ${organization}
      `)
  }

  /**
   * 指定した部門と、ほかの部門か部門なしの行が、一つの仕訳に混ざり、税額を計算している仕訳の数。税額は仕訳と税率ごとに一度だけ
   * 端数処理するので、混ざった仕訳の税額は部門に分けられない。
   */
  private sharedTaxEntries(
    query: JournalTrialBalanceQuery & Readonly<{ organization_id: string }>,
  ) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT count(*) AS shared FROM ${postings} p
        JOIN ${entries} e ON e.record_id = p.entry_id AND e.revision = p.revision
        WHERE p.entry_date BETWEEN ${query.from} AND ${query.to}
          AND json_type(e.snapshot_json, '$.tax_result') = 'object'
          AND EXISTS (SELECT 1 FROM ${lines} l WHERE l.entry_id = p.entry_id AND l.organization_id = ${query.organization_id})
          AND EXISTS (SELECT 1 FROM ${lines} l WHERE l.entry_id = p.entry_id AND l.organization_id IS NOT ${query.organization_id})`,
    )
  }

  /** 勘定科目ごとの、取り消したものも含む最新の版。 */
  private latestAccounts(code?: string) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT a.record_id, a.revision, a.snapshot_json FROM ${accounts} a
      WHERE a.revision = (SELECT max(revision) FROM ${accounts} WHERE record_id = a.record_id)
      ${code === undefined ? sql`` : sql`AND json_extract(a.snapshot_json, '$.code') = ${code}`}
      ORDER BY json_extract(a.snapshot_json, '$.code')`,
    )
  }
}
