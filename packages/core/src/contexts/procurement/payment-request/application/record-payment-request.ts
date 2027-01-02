import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { PaymentRequestRepository } from "@open-base/core/procurement/payment-request/infrastructure/repositories/payment-request.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { PayeeAccount } from "@open-base/core/procurement/payment-request/domain/values/payee-account.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"
import { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"

type Deps = Readonly<{
  paymentRequestRepository: PaymentRequestRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  payee: { name: string; counterparty: { id: string; revision: number } | null }
  currency: string
  amount_minor: number
  issued_on: string
  installments?: { due_on: string; amount_minor: number }[] | undefined
  due_on: string
  method:
    | "bank_transfer"
    | "account_transfer"
    | "cash"
    | "electronic_record_claim"
    | "factoring"
    | "other"
    | null
  bank_account: { id: string; revision: number } | null
  purchase_ids: string[]
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
    form: "electronic" | "scan"
    received_on: string
  }[]
  note: string | null
  status: "draft" | "approved" | "voided" | "discarded"
  application_number: number | null
  reason: string
  key: string
  accountId: string
  /** 全ての依頼を読めるか。読めない人には、ほかの人の依頼を無いものとして断る。 */
  canReadAll: boolean
  /** ほかの人の依頼の承認と取り消しを記録し、取り下げてよいか。 */
  canHandleAll: boolean
  /** 会社の今日。 */
  today: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない版なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 承認と取り消しの版で、指した口座の中身。口座を指さないか、ほかの版なら空。 */
  bankAccounts: readonly PayeeAccount[]
  /** 指した取引先の名前と版が最新か。指さなければ真。下書きの版だけで確かめる。 */
  isPayeeCurrent: boolean
  /** 指した口座の版が、その取引先の使用中の最新の版か。指さなければ真。取り消す版では確かめない。 */
  isBankAccountPayable: boolean
  /** 指した購買のどれもを、その取引先にこれから払えるか。指さなければ真。取り消す版では確かめない。 */
  arePurchasesPayable: boolean
}>

/**
 * 支払依頼の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。承認と取り消しの記録は、直前の版を本文に
 * した承認を、申請した人以外が判断したことを確かめる。口座と購買は、承認を記録するときにも確かめ直す。申請してから承認される
 * までに、口座の番号が変わったり、購買の支払が済んだりすることがあるため。
 */
export class RecordPaymentRequest {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PaymentRequestChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      payee: props.payee,
      currency: props.currency,
      amount_minor: props.amount_minor,
      issued_on: props.issued_on,
      due_on: props.due_on,
      installments: props.installments,
      method: props.method,
      bank_account: props.bank_account,
      purchase_ids: props.purchase_ids,
      evidence: props.evidence,
      note: props.note,
      status: props.status,
      application_number: props.application_number,
      reason: props.reason,
    })

    const loaded = await this.deps.paymentRequestRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest && !props.canReadAll && loaded.latest.requestedBy !== props.accountId) {
      return new NotFoundError("payment_request_not_found")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("payment_request_revision_conflict")
    }

    const approval =
      props.application_number !== null && loaded.latest?.isSubmittable && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            // 払うことの承認は依頼した人が、取り消すことの承認は取り消す人が申請する。
            author: props.status === "voided" ? props.accountId : loaded.latest.requestedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("payment_request_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("payment_request_approval_invalid", undefined, { cause: approval })
    }

    const request = loaded.latest
      ? loaded.latest.change(command, {
          accountId: props.accountId,
          canHandleAll: props.canHandleAll,
          today: props.today,
          approval,
          accounts: props.bankAccounts,
        })
      : PaymentRequestEntity.open(command, { accountId: props.accountId, today: props.today })

    if (request instanceof ApplicationError) {
      return request
    }

    if (props.status === "draft" && !props.isPayeeCurrent) {
      return new ConflictError("payment_request_counterparty_outdated")
    }

    if (command.isActive && !props.isBankAccountPayable) {
      return new ConflictError("payment_request_bank_account_unavailable")
    }

    if (command.isActive && !props.arePurchasesPayable) {
      return new ConflictError("payment_request_purchase_unavailable")
    }

    if (command.isActive && (await this.deps.paymentRequestRepository.isPurchaseTaken(command))) {
      return new ConflictError("payment_request_purchase_taken")
    }

    return this.deps.paymentRequestRepository.save(request, props.key)
  }
}
