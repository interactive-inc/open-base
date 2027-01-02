import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { ApplicationRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/application.repository"
import type { PostingRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/posting.repository"
import { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { ApplicationEntity } from "@open-base/core/recruitment/recruitment/domain/entities/application.entity"

type Deps = Readonly<{
  applicationsRepository: ApplicationRepository
  postingsRepository: PostingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  posting_id: string
  posting_revision: number
  candidate_id: string
  documents?: { attachment_id: string; sha256: string }[] | undefined
  candidate: { name: string; email: string | null; phone: string | null; note: string | null }
  applied_on: string
  stage: string
  status:
    | "accepted"
    | "rejected"
    | "declined"
    | "cancelled"
    | "withdrawn"
    | "screening"
    | "offer_proposed"
    | "offered"
    | "handed_over"
  evaluations: {
    stage: string
    evaluator_id: string
    recommendation: "advance" | "undecided" | "not_advance"
    comment: string | null
    evaluated_on: string
  }[]
  offer: {
    conditions: {
      employer: string
      duties: string
      duties_scope: string
      work_place: string
      work_place_scope: string
      contract:
        | { type: "indefinite" }
        | {
            type: "fixed"
            term: string
            renewal: string
            renewal_limit: string | null
            conversion: string | null
          }
      part_time: boolean
      dispatch: boolean
      trial_period: string | null
      hours: string
      holidays: string
      wages: string
      insurance: string
      smoking: string
      non_regular: {
        pay_raise: boolean
        retirement_allowance: boolean
        bonus: boolean
        consultation_contact: string
        treatment_explanation: string
      } | null
    }
    starts_on: string
    response_due_on: string | null
  } | null
  response: { answer: "accepted" | "declined"; responded_on: string } | null
  closed_on: string | null
  handover: { employee_id: string; handed_over_on: string } | null
  change:
    | { type: "applied" }
    | { type: "evaluated" }
    | { type: "advanced" }
    | { type: "rejected" }
    | { type: "withdrawn" }
    | { type: "offer_proposed" }
    | { type: "offered"; application_number: number }
    | { type: "responded" }
    | { type: "handed_over" }
    | { type: "corrected" }
    | { type: "cancelled" }
  reason: string
  erasureProcedure?: string | undefined
  key: string
  accountId: string
  employeeId: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 引き渡す従業員が従業員台帳にいるか。引き渡しのほかの操作では使わない。 */
  isHandoverEmployeeKnown: boolean
}>

/**
 * 候補者と応募の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 求人の最新の版で選考に関わる人に限り、保存と同じバッチでも確かめ直す。内定はSystemの承認を、引き渡しは従業員台帳の従業員を確かめる。
 */
export class RecordApplication {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.applicationsRepository.load(props.id, props.key)

    const command = new ApplicationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      posting_id: props.posting_id,
      posting_revision: props.posting_revision,
      candidate_id: props.candidate_id,
      candidate: props.candidate,
      documents:
        props.documents ??
        (props.expected_revision > 0
          ? (loaded.replay ?? loaded.latest)?.version.documents
          : undefined),
      applied_on: props.applied_on,
      stage: props.stage,
      status: props.status,
      evaluations: props.evaluations,
      offer: props.offer,
      response: props.response,
      closed_on: props.closed_on,
      handover: props.handover,
      change: props.change,
      reason: props.reason,
    })

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("recruitment_application_revision_conflict")
    }

    const posting = await this.deps.postingsRepository.read(
      props.posting_id,
      props.posting_revision,
    )

    if (!posting) {
      return new NotFoundError("recruitment_posting_not_found")
    }

    if (!posting.latest.isSelectedBy(props.employeeId)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    if (
      !loaded.latest &&
      command.documents &&
      !props.erasureProcedure?.match(/^[^@\s]+@[1-9][0-9]*$/)
    ) {
      return new UnavailableError("recruitment_erasure_approval_unavailable")
    }

    const approval =
      props.change.type === "offered" && loaded.latest?.proposedBy && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.latest.proposedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("recruitment_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("recruitment_offer_approval_invalid", undefined, {
        cause: approval,
      })
    }

    const selection = {
      accountId: props.accountId,
      employeeId: props.employeeId,
      posting: posting.latest,
      shown: posting.shown,
      approval,
    }

    const application = loaded.latest
      ? loaded.latest.change(command, selection)
      : ApplicationEntity.open(command, selection)

    if (application instanceof ApplicationError) {
      return application
    }

    if (props.change.type === "handed_over" && !props.isHandoverEmployeeKnown) {
      return new ConflictError("recruitment_handover_employee_unavailable")
    }

    const result = await this.deps.applicationsRepository.save(application, props.key)

    if (result instanceof ApplicationError && result.code === "reference_unavailable") {
      return new ConflictError("recruitment_selector_changed", undefined, { cause: result })
    }

    return result
  }
}
