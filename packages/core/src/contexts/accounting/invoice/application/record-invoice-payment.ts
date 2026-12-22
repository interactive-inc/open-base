import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import type { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"
import { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"

type Deps = Readonly<{
  invoicePaymentRepository: InvoicePaymentRepository
  invoiceReceivableAdapter: InvoiceReceivableAdapter
  isCustomerVersionCurrent: IsCustomerVersionCurrent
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
  /** 記録の版で作る仕訳の下書きの識別子と勘定科目。仕訳の勘定科目を設定していなければ null。 */
  journal: {
    entryId: string
    accounts: { receivable: string; revenue: string; tax: string; cash: string }
  } | null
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
    const command = omitKeys(props, ["key", "journal"])
    const loaded = await this.deps.invoicePaymentRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(InvoicePaymentEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("invoice_payment_revision_conflict")
    }

    const targets = await this.deps.invoiceReceivableAdapter.findTargets(
      props.allocations.map((allocation) => allocation.invoice_id),
      props.id,
    )

    const payment = InvoicePaymentEntity.change(latest, command, targets)

    if (payment instanceof ApplicationError) {
      return payment
    }

    if (payment.checksCounterparty) {
      const isPayerCurrent = await this.deps.isCustomerVersionCurrent.execute({
        id: payment.counterparty.id,
        revision: payment.counterparty.revision,
        name: payment.counterparty.name,
      })

      if (!isPayerCurrent) {
        return new ConflictError("invoice_payment_counterparty_outdated")
      }
    }

    const entry =
      payment.change.type === "recorded" && props.journal
        ? new InvoiceJournal().payment(payment, props.journal.accounts, props.journal.entryId)
        : null

    return this.deps.invoicePaymentRepository.save(payment, props.key, entry)
  }
}
