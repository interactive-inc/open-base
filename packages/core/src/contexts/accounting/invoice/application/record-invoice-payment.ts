import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { InvoiceReceivableAdapter } from "@open-base/core/accounting/invoice/infrastructure/adapters/invoice-receivable.adapter"
import type { InvoicePaymentRepository } from "@open-base/core/accounting/invoice/infrastructure/repositories/invoice-payment.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { InvoiceJournal } from "@open-base/core/accounting/invoice/domain/services/invoice-journal.service"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"

type Deps = Readonly<{
  invoicePaymentRepository: InvoicePaymentRepository
  invoiceReceivableAdapter: InvoiceReceivableAdapter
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
  refunds?:
    | {
        id: string
        refunded_on: string
        amount_minor: number
        method: "bank_transfer" | "cash" | "other"
        reference: string | null
        status: "active" | "voided"
      }[]
    | undefined
  approval?: { type: "approved"; application_number: number } | undefined
  change:
    | { type: "recorded" }
    | { type: "reallocated" }
    | { type: "voided" }
    | { type: "refunded" }
    | { type: "refund_voided"; refund_id: string }
  reason: string
  accountId: string
  procedure: string | undefined
  submission: SubmissionEvidence | ApplicationError | null
  key: string
  /** 記録の版で、入金した取引先の名称と版が最新か。 */
  isPayerCurrent: boolean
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
    const command = new PaymentChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      counterparty: props.counterparty,
      received_on: props.received_on,
      amount_minor: props.amount_minor,
      method: props.method,
      reference: props.reference,
      allocations: props.allocations,
      refunds: props.refunds,
      approval: props.approval,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.invoicePaymentRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("invoice_payment_revision_conflict")
    }

    if (props.procedure !== undefined || command.approval) {
      if (!command.approval) {
        return new ConflictError("invoice_payment_approval_required")
      }

      const approval = ApprovedSubmission.verify({
        submission: props.submission,
        procedure: props.procedure,
        author: props.accountId,
        submittedAt: loaded.recordedAt ?? "1970-01-01T00:00:00.000Z",
      })

      if (approval instanceof UnavailableError) {
        return new UnavailableError("invoice_payment_approval_unavailable", undefined, {
          cause: approval,
        })
      }

      if (
        approval instanceof ApplicationError ||
        !approval.matches(command.approval.application_number, command.approvalPayload)
      ) {
        return new ConflictError("invoice_payment_approval_invalid", undefined, {
          cause: approval instanceof ApplicationError ? approval : undefined,
        })
      }
    }

    const targets = await this.deps.invoiceReceivableAdapter.findTargets(
      props.allocations.map((allocation) => allocation.invoice_id),
      props.id,
    )

    const payment = loaded.latest
      ? loaded.latest.change(command, targets)
      : InvoicePaymentEntity.open(command, targets)

    if (payment instanceof ApplicationError) {
      return payment
    }

    if (payment.checksCounterparty && !props.isPayerCurrent) {
      return new ConflictError("invoice_payment_counterparty_outdated")
    }

    const entry =
      payment.version.change.type !== "reallocated" && props.journal
        ? new InvoiceJournal().payment(payment, props.journal.accounts, props.journal.entryId)
        : null

    return this.deps.invoicePaymentRepository.save(payment, props.key, entry)
  }
}
