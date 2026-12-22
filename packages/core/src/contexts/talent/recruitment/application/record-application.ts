import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { ApplicationRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/application.repository"
import type { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ApplicationEntity } from "@open-base/core/talent/recruitment/domain/entities/application.entity"

type Deps = Readonly<{
  applicationsRepository: ApplicationRepository
  postingsRepository: PostingRepository
  accountId: string
  employeeId: string
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: WriteEffect }>
  employeeExists: (employeeId: string) => Promise<boolean>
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
}>

/**
 * 候補者と応募の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 求人の最新の版で選考に関わる人であることを確かめ、その版が変わっていないことを保存と同じ
 * バッチで照合する。内定はSystemの承認を、引き渡しは従業員台帳の従業員を確かめる。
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
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(ApplicationEntity.commandOf(replay.snapshot), omitKeys(props, ["key"]))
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

    if (!posting.latest.snapshot.selectors.includes(this.deps.employeeId)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    const authorization =
      props.change.type === "offered" && latest?.proposed_by && recordedAt
        ? await this.deps.authorize(props.change.application_number, latest.proposed_by, recordedAt)
        : null

    const application = ApplicationEntity.change(latest, omitKeys(props, ["key"]), {
      accountId: this.deps.accountId,
      employeeId: this.deps.employeeId,
      posting: posting.latest,
      shown: posting.shown,
      approval: authorization?.approval ?? null,
    })

    if (application instanceof ApplicationError) {
      return application
    }

    const handover = application.handover

    if (
      props.change.type === "handed_over" &&
      handover &&
      !(await this.deps.employeeExists(handover.employee_id))
    ) {
      return new ConflictError("recruitment_handover_employee_not_found")
    }

    return this.deps.applicationsRepository.save(application, props.key, [
      ...(authorization ? [authorization.guard] : []),
      this.deps.postingsRepository.requireLatest(props.posting_id, posting.latest.revision),
    ])
  }
}
