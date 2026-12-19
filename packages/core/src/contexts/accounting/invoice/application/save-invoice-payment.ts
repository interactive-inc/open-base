import {
  invoicePaymentCommandSchema,
  type InvoicePaymentCommand,
} from "@open-base/core/accounting/invoice/domain/payment-command"
import {
  InvoicePaymentEntity,
  invoicePaymentCommandOf,
} from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import type { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import type { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"

export type InvoicePaymentStore = Readonly<{
  payments: Pick<InvoicePaymentRepository, "load" | "save">
  receivables: Pick<InvoiceReceivableAdapter, "findTargets">
}>

export type InvoicePaymentPreparation = Readonly<{
  /** 取引先の版と名称を、版の追記と同じバッチで確かめる文。 */
  references: (payment: InvoicePaymentEntity) => Promise<readonly D1PreparedStatement[]>
  /** 記録の版と同じバッチに並べる、他のcontextへの引き渡し（仕訳の下書きなど）の文。 */
  effects: (
    payment: InvoicePaymentEntity,
    key: string,
  ) => Promise<readonly D1PreparedStatement[] | string>
}>

/**
 * 入金の版を一つ足す。消し込む先の請求書の残りを読んで照合し、同時の消し込みはデータベースが
 * 一つだけ通す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 */
export async function saveInvoicePayment(
  store: InvoicePaymentStore,
  input: InvoicePaymentCommand,
  key: string,
  prepare: InvoicePaymentPreparation,
) {
  const command = invoicePaymentCommandSchema.parse(input)
  const { replay, latest } = await store.payments.load(command.id, key)
  if (replay)
    return JSON.stringify(invoicePaymentCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : ("idempotency_key_reused" as const)
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "invoice_payment_revision_conflict" as const
  const targets = await store.receivables.findTargets(
    command.allocations.map((allocation) => allocation.invoice_id),
    command.id,
  )
  const payment = InvoicePaymentEntity.change(latest, command, targets)
  if (typeof payment === "string") return payment
  const effects = await prepare.effects(payment, key)
  if (typeof effects === "string") return effects
  return store.payments.save(payment, key, await prepare.references(payment), effects)
}
