import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import type { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"

type Deps = Readonly<{
  invoicePaymentRepository: InvoicePaymentRepository
  invoiceReceivableAdapter: InvoiceReceivableAdapter

  /** 取引先の版と名称を、版の追記と同じバッチで確かめる文。 */
  references: (payment: InvoicePaymentEntity) => Promise<readonly WriteEffect[]>
  /** 記録の版と同じバッチに並べる、他のcontextへの引き渡し（仕訳の下書きなど）の文。 */
  effects: (
    payment: InvoicePaymentEntity,
    key: string,
  ) => Promise<readonly WriteEffect[] | ApplicationError>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty: { id: string; revision: number; name: string }
  received_on: string
  amount_minor: number
  method: "bank_transfer" | "cash" | "other"
  reference: string | null
  allocations: { invoice_id: string; amount_minor: number }[]
  status: "active" | "voided"
  change: { type: "recorded" } | { type: "reallocated" } | { type: "voided" }
  reason: string
  key: string
}>

/**
 * 入金の版を一つ足す。消し込む先の請求書の残りを読んで照合し、同時の消し込みはデータベースが
 * 一つだけ通す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 */
export class RecordInvoicePayment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.invoicePaymentRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(InvoicePaymentEntity.commandOf(replay.snapshot), omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision)
      return new ConflictError("invoice_payment_revision_conflict")
    const targets = await this.deps.invoiceReceivableAdapter.findTargets(
      props.allocations.map((allocation) => allocation.invoice_id),
      props.id,
    )
    const payment = InvoicePaymentEntity.change(latest, omitKeys(props, ["key"]), targets)
    if (payment instanceof ApplicationError) return payment
    const effects = await this.deps.effects(payment, props.key)
    if (effects instanceof ApplicationError) return effects
    return this.deps.invoicePaymentRepository.save(
      payment,
      props.key,
      await this.deps.references(payment),
      effects,
    )
  }
}
