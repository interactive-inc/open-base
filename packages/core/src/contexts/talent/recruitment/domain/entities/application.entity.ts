import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ApplicationChangeValue } from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import { ApplicationTransitionService } from "@open-base/core/talent/recruitment/domain/services/application-transition.service"
import type { PostingChangeValue } from "@open-base/core/talent/recruitment/domain/values/posting-change.value"
import { applicationRules } from "@open-base/core/talent/recruitment/lib/application-rules"
import {
  workingConditionsRules,
  type WorkingConditions,
} from "@open-base/core/talent/recruitment/lib/working-conditions-rules"

const applicationTransitionService = new ApplicationTransitionService()

/** 版ごとに導いて残す項目。 */
const derivedSchema = z.strictObject({
  proposed_by: z.uuid().nullable(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive(),
      offer_revision: z.number().int().positive(),
    })
    .nullable(),
  condition_differences: z.array(z.string()).nullable(),
  erase_due_on: z.iso.date().nullable(),
})
/** 保存した一つの版。依頼の項目と、版ごとに導いた項目を持つ。 */
export type ApplicationSnapshot = ApplicationChangeValue & z.infer<typeof derivedSchema>

export type ApplicationContext = Readonly<{
  accountId: string
  employeeId: string
  /** 応募が属する求人の最新の版と、その版の番号。選考に関わる人と消去までの日数はここから読む。 */
  posting: Readonly<{ snapshot: PostingChangeValue; revision: number }>
  /** 応募した時に示していた求人の版。内定の条件との差を求める。 */
  shown: PostingChangeValue
  approval: ApprovedSubmission | null
}>

/** 申請の本文の上限。承認の画面に一度に出せる大きさに抑える。 */
const MAX_TERMS_LENGTH = 10000

/** 暦日を日数だけ進める。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

type Props = Readonly<{
  id: string
  baseRevision: number
  postingId: string
  postingRevision: number
  candidateId: string
  candidate: {
    name: string
    email: string | null
    phone: string | null
    note: string | null
  }
  appliedOn: string
  stage: string
  status:
    | "cancelled"
    | "rejected"
    | "withdrawn"
    | "screening"
    | "offer_proposed"
    | "offered"
    | "accepted"
    | "handed_over"
    | "declined"
  evaluations: {
    stage: string
    evaluator_id: string
    recommendation: "advance" | "undecided" | "not_advance"
    comment: string | null
    evaluated_on: string
  }[]
  offer: {
    conditions: WorkingConditions
    starts_on: string
    response_due_on: string | null
  } | null
  response: { answer: "accepted" | "declined"; responded_on: string } | null
  closedOn: string | null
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
  proposedBy: string | null
  approval: { application_number: number; offer_revision: number } | null
  conditionDifferences: string[] | null
  eraseDueOn: string | null
}>

/**
 * 候補者と応募の版。受け付けた版から、評価、段階の進行、不採用、辞退、内定の案、承認を受けた内定、
 * 承諾か辞退、従業員台帳への引き渡し、訂正、取消を新しい版として足す。操作する人は、応募が属する
 * 求人の最新の版で選考に関わる人でなければならない。
 */
export class ApplicationEntity {
  readonly id
  readonly baseRevision
  readonly postingId
  readonly postingRevision
  readonly candidateId
  readonly candidate
  readonly appliedOn
  readonly stage
  readonly status
  readonly evaluations
  readonly offer
  readonly response
  readonly closedOn
  readonly handover
  readonly change
  readonly reason
  readonly proposedBy
  readonly approval
  readonly conditionDifferences
  readonly eraseDueOn

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.postingId = props.postingId
    this.postingRevision = props.postingRevision
    this.candidateId = props.candidateId
    this.candidate = props.candidate
    this.appliedOn = props.appliedOn
    this.stage = props.stage
    this.status = props.status
    this.evaluations = props.evaluations
    this.offer = props.offer
    this.response = props.response
    this.closedOn = props.closedOn
    this.handover = props.handover
    this.change = props.change
    this.reason = props.reason
    this.proposedBy = props.proposedBy
    this.approval = props.approval
    this.conditionDifferences = props.conditionDifferences
    this.eraseDueOn = props.eraseDueOn
    Object.freeze(this)
  }

  static change(
    previous: ApplicationSnapshot | null,
    input: ApplicationChangeValue,
    context: ApplicationContext,
  ): ApplicationEntity | ApplicationError {
    const next = new ApplicationChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("recruitment_application_revision_conflict")
    }

    if (
      context.posting.snapshot.id !== next.posting_id ||
      !context.posting.snapshot.selectors.includes(context.employeeId)
    ) {
      return new ForbiddenError("recruitment_selector_required")
    }

    if (previous) {
      if (previous.id !== next.id || previous.status === "handed_over") {
        return new ConflictError("invalid_recruitment_application_transition")
      }

      const command = ApplicationEntity.commandOf(previous)

      if (
        !applicationTransitionService.allowsApplicationTransition(
          command,
          next,
          context.posting.snapshot,
          context.employeeId,
        )
      ) {
        return new ConflictError("invalid_recruitment_application_transition")
      }
    } else {
      if (context.posting.snapshot.status !== "open") {
        return new ConflictError("recruitment_posting_closed")
      }

      if (
        next.change.type !== "applied" ||
        next.posting_revision !== context.posting.revision ||
        next.stage !== context.posting.snapshot.stages[0] ||
        next.evaluations.length > 0 ||
        next.offer !== null
      ) {
        return new ConflictError("invalid_recruitment_application_transition")
      }
    }

    if (context.shown.id !== next.posting_id) {
      return new ConflictError("invalid_recruitment_application_transition")
    }

    const approval = ApplicationEntity.approve(previous, next, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const derived = derivedSchema.parse({
      proposed_by:
        next.change.type === "offer_proposed" ? context.accountId : (previous?.proposed_by ?? null),
      approval,
      condition_differences:
        next.offer === null
          ? null
          : workingConditionsRules.conditionDifferences(
              context.shown.conditions,
              next.offer.conditions,
            ),
      erase_due_on: ApplicationEntity.eraseDueOn(
        previous,
        next,
        context.posting.snapshot.retention_days,
      ),
    })

    const payload = ApplicationEntity.approvalPayload({ ...next, ...derived })

    if (payload && payload.offer_terms.length > MAX_TERMS_LENGTH) {
      return new ConflictError("recruitment_offer_terms_too_long")
    }

    return new ApplicationEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      postingId: next.posting_id,
      postingRevision: next.posting_revision,
      candidateId: next.candidate_id,
      candidate: next.candidate,
      appliedOn: next.applied_on,
      stage: next.stage,
      status: next.status,
      evaluations: next.evaluations,
      offer: next.offer,
      response: next.response,
      closedOn: next.closed_on,
      handover: next.handover,
      change: next.change,
      reason: next.reason,
      proposedBy: derived.proposed_by,
      approval: derived.approval,
      conditionDifferences: derived.condition_differences,
      eraseDueOn: derived.erase_due_on,
    })
  }

  /** 保存した版から、版ごとに導いた項目を除いて依頼の形に戻す。再送の比較に使う。 */
  static commandOf(snapshot: ApplicationSnapshot): Readonly<ApplicationChangeValue> {
    return new ApplicationChangeValue({
      id: snapshot.id,
      expected_revision: snapshot.expected_revision,
      posting_id: snapshot.posting_id,
      posting_revision: snapshot.posting_revision,
      candidate_id: snapshot.candidate_id,
      candidate: snapshot.candidate,
      applied_on: snapshot.applied_on,
      stage: snapshot.stage,
      status: snapshot.status,
      evaluations: snapshot.evaluations,
      offer: snapshot.offer,
      response: snapshot.response,
      closed_on: snapshot.closed_on,
      handover: snapshot.handover,
      change: snapshot.change,
      reason: snapshot.reason,
    })
  }

  /**
   * 承認の申請の本文にする内定の案。候補者の氏名や連絡先を入れず、応募の識別子と条件だけを渡す。
   * 承認の記録はSystemに残り、候補者の消去の対象にならないため。
   */
  static approvalPayload(snapshot: ApplicationSnapshot) {
    if (snapshot.status !== "offer_proposed" || snapshot.offer === null) {
      return null
    }

    return {
      application_id: snapshot.id,
      application_revision: snapshot.expected_revision + 1,
      offer_terms: JSON.stringify({
        posting_id: snapshot.posting_id,
        posting_revision: snapshot.posting_revision,
        offer: snapshot.offer,
        condition_differences: snapshot.condition_differences,
      }),
    }
  }

  /** 内定の版では、直前の案の版を本文にした承認を確かめる。それ以外の版は直前の承認を引き継ぐ。 */
  private static approve(
    previous: ApplicationSnapshot | null,
    next: ApplicationChangeValue,
    approval: ApprovedSubmission | null,
  ) {
    if (next.change.type !== "offered") {
      return previous?.approval ?? null
    }

    const payload = previous && ApplicationEntity.approvalPayload(previous)

    if (!payload || !approval?.matches(next.change.application_number, payload)) {
      return new ConflictError("recruitment_offer_approval_invalid")
    }

    return {
      application_number: next.change.application_number,
      offer_revision: payload.application_revision,
    }
  }

  /**
   * 選考を終えた日に求人の消去までの日数を足した日。選考を終えた日が変わらなければ前の期限を保ち、
   * 後から求人の日数を変えても、終えた応募の期限を動かさない。
   */
  private static eraseDueOn(
    previous: ApplicationSnapshot | null,
    next: ApplicationChangeValue,
    retentionDays: number,
  ) {
    if (!applicationRules.CLOSED_STATUSES.includes(next.status) || next.closed_on === null) {
      return null
    }

    if (previous?.erase_due_on && previous.closed_on === next.closed_on) {
      return previous.erase_due_on
    }

    return addDays(next.closed_on, retentionDays)
  }
}
