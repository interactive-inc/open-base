import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import type { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import { ApprovalProcedureValue } from "@open-base/core/commerce/order/domain/values/approval-procedure.value"
import { ApprovedQuotationValue } from "@open-base/core/commerce/order/domain/values/approved-quotation.value"
import { OrderChangeValue } from "@open-base/core/commerce/order/domain/values/order-change.value"

type Deps = Readonly<{
  orderRepository: OrderRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  quotation_id: string
  quotation_revision: number
  /** 見積の承認の申請番号。承認を省いて受注するなら null。 */
  application_number: number | null
  contract?: Readonly<{ id: string; revision: number }> | null | undefined
  confirmation_reference: string
  status: "cancelled" | "confirmed"
  reason: string
  /** 入口で確かめた契約の版と見積の顧客、通貨を保存時にも照合する。 */
  contractProof?: Parameters<OrderRepository["save"]>[2] | null
  key: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 値引きも単価の引き下げも無い見積の承認を省くと、導入先が決めているか。 */
  isApprovalWaivedAtListPrice: boolean
  /** 取り消していない案件に割り当てているか。案件は受注を参照する側なので、入口が読んで渡す。 */
  isAllocated: boolean
  /** 指定の版で提出した見積の本文と、提出した人と時刻。提出した版が無いか、取消なら null。 */
  quotation: Readonly<{
    payload: Readonly<{
      quotation_id: string
      quotation_revision: number
      quotation_terms: string
      currency: string
      total_minor: number
    }>
    submittedBy: string
    submittedAt: string
  }> | null
  /** 見積の版が期限内の最新で、取引先と商談が有効で、商品を今日も提供しているか。取消では使わない。 */
  isQuotationCurrent: boolean
}>

export class RecordOrder {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = new OrderChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      quotation_id: props.quotation_id,
      quotation_revision: props.quotation_revision,
      application_number: props.application_number,
      contract: props.contract,
      confirmation_reference: props.confirmation_reference,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.orderRepository.load(change.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isResultOf(change)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (change.status === "cancelled") {
      const cancelled = loaded.confirmed?.cancel(change)

      if (!cancelled) {
        return new ConflictError("invalid_order_transition")
      }

      if (props.isAllocated) {
        return new ConflictError("order_allocated")
      }

      return this.deps.orderRepository.save(cancelled, props.key)
    }

    if (loaded.confirmed || change.expectedRevision !== 0) {
      return new ConflictError("invalid_order_transition")
    }

    if (!props.quotation) {
      return new ConflictError("order_approval_invalid")
    }

    if (!props.isQuotationCurrent) {
      return new ConflictError("order_quotation_outdated")
    }

    const approval =
      change.applicationNumber === null ? null : this.verifyApproval(props, props.quotation)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const order = OrderEntity.confirm(
      change,
      new ApprovedQuotationValue({
        approval,
        isWaivedAtListPrice: props.isApprovalWaivedAtListPrice,
        payload: props.quotation.payload,
      }),
    )

    if (!order) {
      return new ConflictError(
        change.applicationNumber === null ? "order_approval_required" : "invalid_order_transition",
      )
    }

    if (order.contract) {
      if (
        !props.contractProof ||
        order.contract.id !== props.contractProof.id ||
        order.contract.revision !== props.contractProof.revision ||
        order.agreement.customer_id !== props.contractProof.customerId ||
        order.agreement.currency !== props.contractProof.currency
      ) {
        return new ConflictError("order_contract_unavailable")
      }

      return this.deps.orderRepository.save(order, props.key, props.contractProof)
    }

    return this.deps.orderRepository.save(order, props.key)
  }

  /** 見積の通貨を扱う手続きで、提出した人の申請を本人以外が承認したことを確かめる。 */
  private verifyApproval(props: Props, quotation: NonNullable<Props["quotation"]>) {
    if (!props.procedure) {
      return new UnavailableError("order_approval_unavailable")
    }

    const procedure = new ApprovalProcedureValue({ configured: props.procedure }).forCurrency(
      quotation.payload.currency,
    )

    if (!procedure) {
      return new ConflictError("order_approval_invalid")
    }

    const approval = ApprovedSubmission.verify({
      submission: props.submission,
      author: quotation.submittedBy,
      submittedAt: quotation.submittedAt,
      procedure,
    })

    if (approval instanceof UnavailableError) {
      return new UnavailableError("order_approval_unavailable", undefined, { cause: approval })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("order_approval_invalid", undefined, { cause: approval })
    }

    return approval
  }
}
