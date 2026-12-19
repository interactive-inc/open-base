import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { prepareJournalTax } from "@/api/http/prepare-journal-tax"
import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { openJournalDrafts } from "@open-base/core/accounting/journal/interface/operations/open-journal-drafts"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const accountsSchema = z.strictObject({ receivable: code, revenue: code, tax: code, cash: code })
type InvoiceJournalAccounts = z.infer<typeof accountsSchema>

/**
 * `INVOICE_JOURNAL_ACCOUNTS` の勘定科目。`receivable=130,revenue=400,tax=240,cash=100` の形で、
 * 売掛金、売上、仮受消費税、入金を受ける科目を指定する。未設定ならnull、形が違えば例外。
 */
export function parseInvoiceJournalAccounts(value: string | undefined) {
  if (value === undefined || value.trim() === "") return null
  const pairs = value.split(",").map((pair) => pair.trim().split("="))
  const parsed = accountsSchema.safeParse(
    Object.fromEntries(pairs.map(([key, account]) => [key?.trim(), account?.trim()])),
  )
  if (!parsed.success || pairs.some((pair) => pair.length !== 2))
    throw new HTTPException(503, { message: "invoice_journal_unavailable" })
  return parsed.data
}

const line = (
  side: "debit" | "credit",
  account: string,
  amount: number,
  role: "amount" | "tax",
  tax: InvoiceEntity["snapshot"]["lines"][number]["tax"] | null,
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
export function invoiceJournalDraft(
  entity: InvoiceEntity,
  accounts: InvoiceJournalAccounts,
  id: string = crypto.randomUUID(),
) {
  const { snapshot } = entity
  const result = snapshot.tax_result
  const returning = snapshot.kind === "return"
  const revenue = returning ? "debit" : "credit"
  const receivable = returning ? "credit" : "debit"
  const exclusive = snapshot.price_basis === "exclusive"
  const groups = result.groups.flatMap((group) => {
    const amount = exclusive ? group.consideration_minor : group.total_minor
    const first = snapshot.lines[group.lines[0] ?? -1]
    return amount > 0 && first ? [line(revenue, accounts.revenue, amount, "amount", first.tax)] : []
  })
  const tax =
    exclusive && result.tax_minor > 0
      ? [line(revenue, accounts.tax, result.tax_minor, "tax", null)]
      : []
  return {
    id,
    expected_revision: 0,
    entry_date: snapshot.issued_on,
    description: returning ? "返還の請求書の交付" : "請求書の交付",
    counterparty: snapshot.counterparty,
    lines: [
      line(receivable, accounts.receivable, snapshot.total_minor, "amount", null),
      ...groups,
      ...tax,
    ],
    tax: { price_basis: snapshot.price_basis, rounding: result.rounding },
    source: {
      context: "invoice",
      record_id: snapshot.id,
      revision: snapshot.expected_revision + 1,
    },
    corrects: null,
    evidence: [],
    status: "draft",
    change: { type: "drafted" },
    reason: "請求書の交付から起こした下書き",
  }
}

/** 記録した入金の仕訳の下書き。入金の額を借方に、売掛金を貸方に置く。払い過ぎも売掛金の貸方に残す。 */
export function paymentJournalDraft(
  entity: InvoicePaymentEntity,
  accounts: InvoiceJournalAccounts,
  id: string = crypto.randomUUID(),
) {
  const { snapshot } = entity
  return {
    id,
    expected_revision: 0,
    entry_date: snapshot.received_on,
    description: "入金の記録",
    counterparty: snapshot.counterparty,
    lines: [
      line("debit", accounts.cash, snapshot.amount_minor, "amount", null),
      line("credit", accounts.receivable, snapshot.amount_minor, "amount", null),
    ],
    tax: null,
    source: { context: "invoice_payment", record_id: snapshot.id, revision: 1 },
    corrects: null,
    evidence: [],
    status: "draft",
    change: { type: "drafted" },
    reason: "入金の記録から起こした下書き",
  }
}

/**
 * 請求書の交付と入金の記録から、仕訳の下書きを同じバッチに並べる文を作る。`journal` の機能が有効で、
 * `INVOICE_JOURNAL_ACCOUNTS` を設定したときだけ作る。下書きは計上せず、締めた期間の日付でも作る。
 * 計上は仕訳の権限を持つ人が承認を受けて行う。
 */
export function prepareInvoiceJournal(
  actor: CatalogStorageContext & Readonly<{ permissionKeys: ReadonlySet<string> }>,
  disabled: readonly string[],
  setting: string | undefined,
) {
  const accountsOf = () =>
    disabled.includes("journal") ? null : parseInvoiceJournalAccounts(setting)
  const prepare = async (draft: unknown, key: string) => {
    const drafts = openJournalDrafts(actor, {
      accountId: actor.accountId,
      tax: prepareJournalTax(actor, disabled),
      references: async () => [],
    })
    const prepared = await drafts.prepare(draft, key)
    return typeof prepared === "string" ? prepared : prepared.statements
  }
  return {
    invoice: async (entity: InvoiceEntity, key: string) => {
      const accounts = entity.snapshot.status === "issued" ? accountsOf() : null
      return accounts ? prepare(invoiceJournalDraft(entity, accounts), key) : []
    },
    payment: async (entity: InvoicePaymentEntity, key: string) => {
      const accounts = entity.snapshot.change.type === "recorded" ? accountsOf() : null
      return accounts ? prepare(paymentJournalDraft(entity, accounts), key) : []
    },
  }
}
