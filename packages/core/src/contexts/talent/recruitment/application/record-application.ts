import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { ApplicationRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/application.repository"
import type { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { ApplicationEntity } from "@open-base/core/talent/recruitment/domain/entities/application.entity"

type Deps = Readonly<{
  applicationsRepository: ApplicationRepository
  postingsRepository: PostingRepository
  approval: VerifyApprovedSubmission
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  posting_id: string
  posting_revision: number
  candidate_id: string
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
  key: string
  accountId: string
  employeeId: string
  procedure: string | undefined
  /** 引き渡す従業員が従業員台帳にいるか。引き渡しのほかの操作では使わない。 */
  isHandoverEmployeeKnown: boolean
  at: Date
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
    const change = omitKeys(props, [
      "key",
      "accountId",
      "employeeId",
      "procedure",
      "isHandoverEmployeeKnown",
      "at",
    ])

    const loaded = await this.deps.applicationsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(ApplicationEntity.commandOf(replay.snapshot), change)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("recruitment_application_revision_conflict")
    }

    const posting = await this.deps.postingsRepository.read(
      props.posting_id,
      props.posting_revision,
    )

    if (!posting) {
      return new NotFoundError("recruitment_posting_not_found")
    }

    if (!posting.latest.snapshot.selectors.includes(props.employeeId)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    const authorization =
      props.change.type === "offered" && latest?.proposed_by && recordedAt
        ? await this.deps.approval.execute({
            number: props.change.application_number,
            author: latest.proposed_by,
            submittedAt: recordedAt,
            accountId: props.accountId,
            procedure: props.procedure,
            at: props.at,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("recruitment_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("recruitment_offer_approval_invalid", undefined, {
        cause: authorization,
      })
    }

    const application = ApplicationEntity.change(latest, change, {
      accountId: props.accountId,
      employeeId: props.employeeId,
      posting: posting.latest,
      shown: posting.shown,
      approval: authorization?.approval ?? null,
    })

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
