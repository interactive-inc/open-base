import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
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
  tax: Readonly<{
    category: string
    taxed_on: string
    date_basis: string
    transitional: Readonly<Record<string, string>> | null
  }> | null,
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
    if (entity.version.status === "voided") {
      return {
        id,
        reverses: { context: "invoice", record_id: entity.id, revision: entity.revision - 1 },
        source: { context: "invoice_void", record_id: entity.id, revision: entity.revision },
      }
    }

    const result = entity.taxing.tax
    const returning = entity.version.kind === "return"
    const revenue = returning ? "debit" : "credit"
    const receivable = returning ? "credit" : "debit"
    // 登録の履歴がない免税の自社は請求総額を売上にし、税額を別の科目に分けない。
    const exempt = entity.taxing.issuer.registration_number === null
    const exclusive = !exempt && entity.version.price_basis === "exclusive"

    const groups = result.groups.flatMap((group) => {
      const amount = exclusive ? group.consideration_minor : group.total_minor
      const first = entity.version.lines[group.lines[0] ?? -1]

      return amount > 0 && first
        ? [line(revenue, accounts.revenue, amount, "amount", exempt ? null : first.tax)]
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
      tax: exempt ? null : { price_basis: entity.version.price_basis, rounding: result.rounding },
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
    if (entity.version.change.type === "voided" || entity.version.change.type === "refund_voided") {
      const context = entity.version.change.type === "voided" ? "invoice_payment" : "invoice_refund"

      const recordId =
        entity.version.change.type === "voided"
          ? entity.id
          : entity.id + ":" + entity.version.change.refund_id

      return {
        id,
        reverses: {
          context,
          record_id: recordId,
          revision: entity.version.change.type === "voided" ? 1 : null,
        },
        source: { context: context + "_void", record_id: recordId, revision: entity.revision },
      }
    }

    const refund =
      entity.version.change.type === "refunded" ? entity.version.refunds?.at(-1) : undefined

    const amount = refund?.amount_minor ?? entity.version.amount_minor

    return {
      id,
      expected_revision: 0,
      entry_date: refund?.refunded_on ?? entity.version.received_on,
      description: refund ? "返金の記録" : "入金の記録",
      counterparty: entity.version.counterparty,
      lines: [
        line(refund ? "credit" : "debit", accounts.cash, amount, "amount", null),
        line(refund ? "debit" : "credit", accounts.receivable, amount, "amount", null),
      ],
      tax: null,
      source: refund
        ? {
            context: "invoice_refund",
            record_id: entity.id + ":" + refund.id,
            revision: entity.revision,
          }
        : { context: "invoice_payment", record_id: entity.id, revision: 1 },
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: refund ? "返金の記録から起こした下書き" : "入金の記録から起こした下書き",
    }
  }
}
