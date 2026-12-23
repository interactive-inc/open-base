import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import type { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"

type InvoiceJournalAccounts = Readonly<{
  receivable: string
  revenue: string
  tax: string
  cash: string
}>
const line = (
  side: "debit" | "credit",
  account: string,
  amount: number,
  role: "amount" | "tax",
  tax: InvoiceChangeValue["lines"][number]["tax"] | null,
) => ({
  side,
  account_code: account,
  sub_account_code: null,
  amount_minor: amount,
  role,
  tax,
  memo: null,
})

/**
 * 交付した請求書の仕訳の下書き。請求書は売掛金を借方に、税率の組ごとの売上と、税抜なら消費税の合計を
 * 貸方に置く。返還の請求書は貸借を入れ替える。税率の組の行には組の明細の区分と取引の日付を写すので、
 * 仕訳の側が同じ端数処理で計算し直した税額と一致する。
 */
export class InvoiceJournal {
  invoice(entity: InvoiceEntity, accounts: InvoiceJournalAccounts, id: string) {
    const result = entity.taxing.tax
    const returning = entity.version.kind === "return"
    const revenue = returning ? "debit" : "credit"
    const receivable = returning ? "credit" : "debit"
    const exclusive = entity.version.price_basis === "exclusive"

    const groups = result.groups.flatMap((group) => {
      const amount = exclusive ? group.consideration_minor : group.total_minor
      const first = entity.version.lines[group.lines[0] ?? -1]

      return amount > 0 && first
        ? [line(revenue, accounts.revenue, amount, "amount", first.tax)]
        : []
    })

    const tax =
      exclusive && result.tax_minor > 0
        ? [line(revenue, accounts.tax, result.tax_minor, "tax", null)]
        : []

    return {
      id,
      expected_revision: 0,
      entry_date: entity.version.issued_on,
      description: returning ? "返還の請求書の交付" : "請求書の交付",
      counterparty: entity.version.counterparty,
      lines: [
        line(receivable, accounts.receivable, result.total_minor, "amount", null),
        ...groups,
        ...tax,
      ],
      tax: { price_basis: entity.version.price_basis, rounding: result.rounding },
      source: {
        context: "invoice",
        record_id: entity.id,
        revision: entity.revision,
      },
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: "請求書の交付から起こした下書き",
    }
  }

  /** 記録した入金の仕訳の下書き。入金の額を借方に、売掛金を貸方に置く。払い過ぎも売掛金の貸方に残す。 */
  payment(entity: InvoicePaymentEntity, accounts: InvoiceJournalAccounts, id: string) {
    return {
      id,
      expected_revision: 0,
      entry_date: entity.version.received_on,
      description: "入金の記録",
      counterparty: entity.version.counterparty,
      lines: [
        line("debit", accounts.cash, entity.version.amount_minor, "amount", null),
        line("credit", accounts.receivable, entity.version.amount_minor, "amount", null),
      ],
      tax: null,
      source: { context: "invoice_payment", record_id: entity.id, revision: 1 },
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: "入金の記録から起こした下書き",
    }
  }
}
