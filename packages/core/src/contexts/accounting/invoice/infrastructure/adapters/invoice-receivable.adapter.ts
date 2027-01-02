import { ReadTaxGroupTotals } from "@open-base/core/accounting/tax/interface/queries/read-tax-group-totals"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import {
  invoiceAllocations as allocations,
  invoiceIssues as issues,
  invoicePaymentRevisions as payments,
  invoiceRevisions as invoices,
} from "@open-base/core/database/schema/accounting/invoice"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 売掛金の一覧。`overdue_on` を指定すると、その日より前が支払期日で残りのある請求書だけを返す。 */
type InvoiceReceivableQuery = Readonly<{
  counterparty_id?: string
  overdue_on?: string
  /** この日までが支払期日の請求書だけを返す。 */
  due_through?: string
  as_of?: string
  recorded_through?: string
  offset: number
  limit: number
}>

type ReceivableRow = {
  invoice_id: string
  revision: number
  number: number
  counterparty_id: string
  counterparty_name: string
  issued_on: string
  due_on: string
  total_minor: number
  returned_minor: number
  allocated_minor: number
  outstanding_minor: number
}

type TargetRow = {
  id: string
  kind: "invoice" | "return"
  status: "draft" | "issued" | "voided" | "discarded"
  counterparty_id: string
  outstanding_minor: number
}

type Cutoff = Pick<InvoiceReceivableQuery, "as_of" | "recorded_through">

/** 対象とする取引日と、その事実を知っていた時刻を別々に扱う。 */
const known = (recordedAt: SQL, cutoff?: Cutoff) =>
  cutoff?.recorded_through ? sql`AND ${recordedAt} <= ${cutoff.recorded_through}` : sql``

/** 各請求書の最新の版。 */
const latestOf = (record: SQL, cutoff?: Cutoff) =>
  sql`(SELECT max(latest.revision) FROM ${invoices} latest WHERE latest.record_id = ${record} ${known(sql`latest.recorded_at`, cutoff)})`

/** 請求書ごとの、今の消し込みの合計。入金ごとに最新の版の消し込みだけを数える。 */
const allocatedOf = (invoice: SQL, excluding: string | null, cutoff?: Cutoff) =>
  sql`(SELECT coalesce(sum(a.amount_minor), 0) FROM ${allocations} a
    WHERE a.invoice_id = ${invoice}
      ${excluding === null ? sql`` : sql`AND a.payment_id != ${excluding}`}
      AND a.revision = (SELECT max(p.revision) FROM ${payments} p WHERE p.record_id = a.payment_id
        ${known(sql`p.recorded_at`, cutoff)}
        ${cutoff?.as_of ? sql`AND json_extract(p.snapshot_json, '$.received_on') <= ${cutoff.as_of}` : sql``}))`

/** 請求書ごとの、交付して取り消していない返還の請求書の税込の額の合計。 */
const returnedOf = (invoice: SQL, cutoff?: Cutoff) =>
  sql`(SELECT coalesce(sum(r.total_minor), 0) FROM ${issues} r
    WHERE r.original_invoice_id = ${invoice} AND r.kind = 'return'
      ${cutoff?.as_of ? sql`AND r.issued_on <= ${cutoff.as_of}` : sql``}
      AND (SELECT json_extract(v.snapshot_json, '$.status') FROM ${invoices} v
        WHERE v.record_id = r.invoice_id ${known(sql`v.recorded_at`, cutoff)} ORDER BY v.revision DESC LIMIT 1) = 'issued')`

/**
 * 交付した請求書の残り。税込の額から、交付した返還の請求書と、入金の今の消し込みを引く。返品が
 * 入金の後なら残りは負になり、払い過ぎとして返す。送金はしない。
 */
export class InvoiceReceivableAdapter {
  constructor(private readonly c: Context) {}

  /** 交付日に基づいて、取り消していない請求と返還を集計する。入金の有無は問わない。 */
  async taxGroups(query: {
    from: string
    to: string
    counterparty_id?: string | undefined
    recorded_through?: string | undefined
  }) {
    const groups = new ReadTaxGroupTotals(this.c)

    const statement =
      groups.statement(sql`SELECT 'sales' AS side,g.value AS part,CASE i.kind WHEN 'return' THEN -1 ELSE 1 END AS sign
      FROM ${issues} i JOIN ${invoices} current ON current.record_id=i.invoice_id
      AND current.revision=${latestOf(sql`i.invoice_id`, query)}
      JOIN json_each(current.snapshot_json,'$.tax_result.groups') g
      WHERE json_extract(current.snapshot_json,'$.status')='issued' AND i.issued_on BETWEEN ${query.from} AND ${query.to}
      ${query.counterparty_id ? sql`AND i.counterparty_id=${query.counterparty_id}` : sql``}`)

    const batch = await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])

    return groups.totals(batch[0]?.results ?? [])
  }

  /**
   * 取り消していない請求書のうち、残りが0でないものを支払期日の順に返す。返した請求書の識別子と版を
   * 監査に残してから返す。
   */
  async list(query: InvoiceReceivableQuery) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT * FROM (
        SELECT i.invoice_id AS invoice_id, current.revision AS revision, i.number AS number,
          i.counterparty_id AS counterparty_id,
          json_extract(current.snapshot_json, '$.counterparty.name') AS counterparty_name,
          i.issued_on AS issued_on, i.due_on AS due_on, i.total_minor AS total_minor,
          ${returnedOf(sql`i.invoice_id`, query)} AS returned_minor,
          ${allocatedOf(sql`i.invoice_id`, null, query)} AS allocated_minor
        FROM ${issues} i
        JOIN ${invoices} current ON current.record_id = i.invoice_id
          AND current.revision = ${latestOf(sql`i.invoice_id`, query)}
        WHERE i.kind = 'invoice' AND json_extract(current.snapshot_json, '$.status') = 'issued'
          ${query.as_of ? sql`AND i.issued_on <= ${query.as_of}` : sql``}
          ${query.counterparty_id === undefined ? sql`` : sql`AND i.counterparty_id = ${query.counterparty_id}`}
      ) receivable
      WHERE total_minor - returned_minor - allocated_minor != 0
        ${query.overdue_on === undefined ? sql`` : sql`AND due_on < ${query.overdue_on} AND total_minor - returned_minor - allocated_minor > 0`}
        ${query.due_through === undefined ? sql`` : sql`AND due_on <= ${query.due_through}`}
      ORDER BY due_on, number LIMIT ${query.limit} OFFSET ${query.offset}`,
    )

    const result = (
      await this.c.env.DB.batch<Omit<ReceivableRow, "outstanding_minor">>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("invoice_receivable_read_unavailable")
    }

    await this.c.var.revisions.access.disclose(
      "invoice",
      result.results.map((row) => ({ id: row.invoice_id, revision: row.revision })),
    )

    return result.results.map(
      (row): ReceivableRow => ({
        ...row,
        outstanding_minor: row.total_minor - row.returned_minor - row.allocated_minor,
      }),
    )
  }

  /**
   * 消し込む先の請求書の今の状態。残りは指定した入金の消し込みを除いて求める。照合だけに使い、
   * 利用者には返さない。
   */
  async findTargets(ids: readonly string[], excludingPaymentId: string) {
    if (ids.length === 0) {
      return []
    }

    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id,
          json_extract(current.snapshot_json, '$.kind') AS kind,
          json_extract(current.snapshot_json, '$.status') AS status,
          json_extract(current.snapshot_json, '$.counterparty.id') AS counterparty_id,
          coalesce(i.total_minor, 0) - ${returnedOf(sql`current.record_id`)}
            - ${allocatedOf(sql`current.record_id`, excludingPaymentId)} AS outstanding_minor
        FROM ${invoices} current
        LEFT JOIN ${issues} i ON i.invoice_id = current.record_id
        WHERE current.record_id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))
          AND current.revision = ${latestOf(sql`current.record_id`)}`,
    )

    const result = (
      await this.c.env.DB.batch<TargetRow>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    if (!result) {
      throw new Error("invoice_receivable_read_unavailable")
    }

    return result.results
  }
}
