import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  invoiceCommandSchema,
  type InvoiceCommand,
} from "@open-base/core/accounting/invoice/domain/invoice-command"
import {
  InvoiceEntity,
  invoiceCommandOf,
} from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import type { InvoiceOrderAgreement } from "@open-base/core/accounting/invoice/domain/policies/check-invoice-order.policy"
import type { InvoiceRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice.repository"

export type InvoiceStore = Readonly<{
  invoices: Pick<InvoiceRepository, "load" | "findOriginal" | "save">
}>

/** 下書きと訂正の版の発行者と税額、計算に使った登録情報の版を同じバッチで確かめる文。 */
export type InvoiceDrafting =
  | Readonly<{ issuer: unknown; tax: unknown; guards: readonly D1PreparedStatement[] }>
  | "invoice_issuer_unregistered"
  | "invoice_tax_rounding_unset"
  | "invoice_tax_invalid"

export type InvoicePreparation = Readonly<{
  accountId: string
  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 業務context同士は依存しないため、合成側が消費税の公開操作で発行者と税額を求める。 */
  draft: (invoice: InvoiceCommand) => Promise<InvoiceDrafting>
  /** 受注で合意した条件と、受注が取り消されていないことを同じバッチで確かめる文。無ければnull。 */
  order: (
    orderId: string,
  ) => Promise<{ agreement: InvoiceOrderAgreement; guard: D1PreparedStatement } | null>
  /** 取引先、契約、発行者の登録情報を、版の追記と同じバッチで確かめる文。 */
  references: (invoice: InvoiceEntity) => Promise<readonly D1PreparedStatement[]>
  /** 交付の版と同じバッチに並べる、他のcontextへの引き渡し（仕訳の下書きなど）の文。 */
  effects: (invoice: InvoiceEntity, key: string) => Promise<readonly D1PreparedStatement[] | string>
}>

/**
 * 請求書の版を一つ足す前の確認。再送なら保存済みの版を、そうでなければ検証した版と、同じバッチで
 * 照合する文と、同じバッチで引き渡す文を返す。
 */
export async function planInvoice(
  store: InvoiceStore,
  input: InvoiceCommand,
  key: string,
  prepare: InvoicePreparation,
) {
  const command = invoiceCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await store.invoices.load(command.id, key)
  if (replay)
    return JSON.stringify(invoiceCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { replay: { id: command.id, revision: replay.revision } }
      : ("idempotency_key_reused" as const)
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "invoice_revision_conflict" as const
  const { change } = command
  const drafting = change.type === "drafted" || change.type === "revised"
  const drafted = drafting ? await prepare.draft(command) : null
  if (typeof drafted === "string") return drafted
  const approving = change.type === "issued" || change.type === "voided"
  const author = change.type === "issued" ? latest?.prepared_by : prepare.accountId
  const authorization =
    approving && latest && recordedAt && author
      ? await prepare.authorize(change.application_number, author, recordedAt)
      : null
  const checking = drafting || change.type === "issued"
  const original =
    command.original && checking
      ? await store.invoices.findOriginal(command.original.invoice_id, command.id)
      : null
  const order =
    command.basis?.type === "order" && checking ? await prepare.order(command.basis.order_id) : null
  const invoice = InvoiceEntity.change(latest, command, {
    accountId: prepare.accountId,
    approval: authorization?.approval ?? null,
    drafting: drafted ? { issuer: drafted.issuer, tax: drafted.tax } : null,
    original,
    order: order?.agreement ?? null,
  })
  if (typeof invoice === "string") return invoice
  const effects = await prepare.effects(invoice, key)
  if (typeof effects === "string") return effects
  const references = [
    ...(authorization ? [authorization.guard] : []),
    ...(drafted?.guards ?? []),
    ...(order ? [order.guard] : []),
    ...(await prepare.references(invoice)),
  ]
  return { invoice, references, effects }
}

/** 請求書の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export async function saveInvoice(
  store: InvoiceStore,
  input: InvoiceCommand,
  key: string,
  prepare: InvoicePreparation,
) {
  const plan = await planInvoice(store, input, key, prepare)
  if (typeof plan === "string") return plan
  if ("replay" in plan) return plan.replay
  return store.invoices.save(plan.invoice, key, plan.references, plan.effects)
}
