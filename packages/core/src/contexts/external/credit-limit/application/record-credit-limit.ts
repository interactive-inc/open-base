import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { CreditLimitRepository } from "@open-base/core/external/credit-limit/infrastructure/repositories/credit-limit.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"
import { CreditLimitEntity } from "@open-base/core/external/credit-limit/domain/entities/credit-limit.entity"

type Deps = Readonly<{
  creditLimitRepository: CreditLimitRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  currency: string
  limit_minor: number
  effective_on: string
  review_on: string | null
  basis: string
  status: "requested" | "approved" | "withdrawn"
  application_number: number | null
  reason: string
  key: string
  accountId: string
  /** 全ての申請を読めるか。読めない人には、ほかの人の申請を無いものとして断る。 */
  canReadAll: boolean
  /** 承認の番号の無い、承認済みの決定を最初の版で受けるか。承認の記録の無い、前に決めた限度額を移す入口だけが真を渡す。 */
  waivesApproval: boolean
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない版なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 最初の版と、直した申請の版で、取引先の名前と版が最新か。 */
  isCounterpartyCurrent: boolean
}>

/**
 * 与信の限度額の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。承認の記録は、直前の申請の版を本文に
 * した承認を、申請した人以外が判断したことを確かめる。同じ取引先と通貨の申請は、決まるまで一つだけにする。二つあると、
 * 承認する人がどちらの額を認めたのか分からなくなるため。
 */
export class RecordCreditLimit {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CreditLimitChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      counterparty_id: props.counterparty_id,
      counterparty_revision: props.counterparty_revision,
      counterparty_name: props.counterparty_name,
      currency: props.currency,
      limit_minor: props.limit_minor,
      effective_on: props.effective_on,
      review_on: props.review_on,
      basis: props.basis,
      status: props.status,
      application_number: props.application_number,
      reason: props.reason,
    })

    const loaded = await this.deps.creditLimitRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest && !props.canReadAll && loaded.latest.requestedBy !== props.accountId) {
      return new NotFoundError("credit_limit_not_found")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("credit_limit_revision_conflict")
    }

    const approval =
      props.status === "approved" && loaded.latest?.approvalPayload && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.latest.requestedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("credit_limit_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("credit_limit_approval_invalid", undefined, { cause: approval })
    }

    const limit = loaded.latest
      ? loaded.latest.change(command, { accountId: props.accountId, approval })
      : CreditLimitEntity.open(command, {
          accountId: props.accountId,
          waivesApproval: props.waivesApproval,
        })

    if (limit instanceof ApplicationError) {
      return limit
    }

    if ((!loaded.latest || props.status === "requested") && !props.isCounterpartyCurrent) {
      return new ConflictError("credit_limit_counterparty_outdated")
    }

    if (
      !loaded.latest &&
      props.status === "requested" &&
      (await this.deps.creditLimitRepository.hasPending(command))
    ) {
      return new ConflictError("credit_limit_request_pending")
    }

    return this.deps.creditLimitRepository.save(limit, props.key)
  }
}
