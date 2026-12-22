import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  PrivacyRequestValue,
  type PrivacyNonComplianceStatus,
  type PrivacyRequestChange,
  type PrivacyRequestStatus,
  type PrivacyRequestKind,
  type PrivacyRequester,
} from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { privacyTransitionRules } from "@open-base/core/compliance/privacy/lib/privacy-transition-rules"
import { privacyApprovalRules } from "@open-base/core/compliance/privacy/lib/privacy-approval-rules"

/** 本人が答えを受け取る終わり方か。取り下げは含まない。 */
function isDecision(status: PrivacyRequestStatus) {
  return status !== "withdrawn" && privacyTransitionRules.isPrivacyRequestFinal(status)
}

type PrivacyRequestDecisionContext = Readonly<{
  now: Date
  /** 請求者と、代理人がいれば代理人の、最後の本人確認が確認済みか。 */
  verified: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 応じない部分を含めて終えるときに、合成側が確かめたSystemの承認。 */
  approval: ApprovedSubmission | null
}>

/** 版の形の規則。状態と、案と応答の組み合わせ。 */
function shapeFailure(next: PrivacyRequestChange): ApplicationError | null {
  const final = privacyTransitionRules.isPrivacyRequestFinal(next.status)
  if (next.proposal !== null && final) {
    return new ConflictError("privacy_proposal_invalid")
  }
  if (!isDecision(next.status)) {
    return next.response === null ? null : new ConflictError("privacy_response_invalid")
  }
  const response = next.response
  if (response === null) {
    return new ConflictError("privacy_response_invalid")
  }
  if (PrivacyRequestEntity.isNonCompliance(next.status)) {
    return response.non_compliance_reason !== null && response.application_number !== null
      ? null
      : new ConflictError("privacy_response_invalid")
  }
  return response.non_compliance_reason === null && response.application_number === null
    ? null
    : new ConflictError("privacy_response_invalid")
}
type PrivacyRequestAgent = {
  kind: "legal_representative" | "delegated_agent"
  name: string
  authority_evidence:
    | "other"
    | "family_register"
    | "guardianship_registration"
    | "power_of_attorney"
} | null
type PrivacyRequestScope = {
  description: string
  categories: (
    | "other"
    | "contact"
    | "identity"
    | "employment"
    | "inquiry"
    | "transaction"
    | "provision_record"
  )[]
}
type PrivacyRequestProposal = {
  status: "partially_responded" | "refused"
  non_compliance_reason: string
} | null
type PrivacyRequestResponse = {
  summary: string
  non_compliance_reason: string | null
  application_number: number | null
} | null

type Props = Readonly<{
  id: string
  baseRevision: number
  kind: PrivacyRequestKind
  requester: PrivacyRequester
  agent: PrivacyRequestAgent
  scope: PrivacyRequestScope
  receivedAt: string
  dueOn: string | null
  status: PrivacyRequestStatus
  proposal: PrivacyRequestProposal
  response: PrivacyRequestResponse
  reason: string
}>

/**
 * 個人情報の請求の版。最初の版は受付（received）で、種類、請求者、代理人、受け付けた日時は変えない。状態は
 * `canTransitionPrivacyRequest` の範囲で進める。対応済み、一部の対応、拒否は人が本人のセッションで記録し、対応済みと
 * 一部の対応は本人確認を済ませてから記録する。一部の対応と拒否は、前の版に書いた案と同じ終わり方と理由で、その版の
 * Systemの承認を付けて記録する。
 */
export class PrivacyRequestEntity {
  readonly id
  readonly baseRevision
  readonly kind
  readonly requester
  readonly agent
  readonly scope
  readonly receivedAt
  readonly dueOn
  readonly status
  readonly proposal
  readonly response
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.kind = props.kind
    this.requester = props.requester
    this.agent = props.agent
    this.scope = props.scope
    this.receivedAt = props.receivedAt
    this.dueOn = props.dueOn
    this.status = props.status
    this.proposal = props.proposal
    this.response = props.response
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 応じない部分を含む終わり方か。 */
  static isNonCompliance(status: PrivacyRequestStatus): status is PrivacyNonComplianceStatus {
    return (
      PrivacyRequestValue.PRIVACY_NON_COMPLIANCE_STATUSES as ReadonlyArray<PrivacyRequestStatus>
    ).includes(status)
  }

  static change(
    previous: PrivacyRequestChange | null,
    input: PrivacyRequestChange,
    context: PrivacyRequestDecisionContext,
  ): PrivacyRequestEntity | ApplicationError {
    const next = new PrivacyRequestValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("privacy_revision_conflict")
    }

    const shape = shapeFailure(next)

    if (shape) {
      return shape
    }

    if (!previous) {
      if (next.status !== "received") {
        return new ConflictError("privacy_status_invalid")
      }

      if (Date.parse(next.received_at) > context.now.getTime()) {
        return new ConflictError("privacy_received_in_future")
      }

      return new PrivacyRequestEntity({
        id: next.id,
        baseRevision: next.expected_revision,
        kind: next.kind,
        requester: next.requester,
        agent: next.agent,
        scope: next.scope,
        receivedAt: next.received_at,
        dueOn: next.due_on,
        status: next.status,
        proposal: next.proposal,
        response: next.response,
        reason: next.reason,
      })
    }

    if (
      previous.id !== next.id ||
      previous.kind !== next.kind ||
      previous.received_at !== next.received_at ||
      JSON.stringify(previous.requester) !== JSON.stringify(next.requester) ||
      JSON.stringify(previous.agent) !== JSON.stringify(next.agent)
    ) {
      return new ConflictError("privacy_content_fixed")
    }

    if (!privacyTransitionRules.canTransitionPrivacyRequest(previous.status, next.status)) {
      return new ConflictError("privacy_transition_invalid")
    }

    if (isDecision(next.status) && !context.decidedByHuman) {
      return new ForbiddenError("privacy_human_decision_required")
    }

    if (
      privacyTransitionRules.PRIVACY_RESPONDING_STATUSES.includes(next.status) &&
      !context.verified
    ) {
      return new ConflictError("privacy_identity_unverified")
    }

    if (PrivacyRequestEntity.isNonCompliance(next.status)) {
      const proposal = previous.proposal

      if (
        proposal === null ||
        proposal.status !== next.status ||
        proposal.non_compliance_reason !== next.response?.non_compliance_reason
      ) {
        return new ConflictError("privacy_proposal_mismatch")
      }

      const payload = privacyApprovalRules.privacyApprovalPayloadOf(previous)

      if (
        !payload ||
        !context.approval?.matches(next.response?.application_number ?? undefined, payload)
      ) {
        return new ConflictError("privacy_approval_invalid")
      }
    }

    return new PrivacyRequestEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      kind: next.kind,
      requester: next.requester,
      agent: next.agent,
      scope: next.scope,
      receivedAt: next.received_at,
      dueOn: next.due_on,
      status: next.status,
      proposal: next.proposal,
      response: next.response,
      reason: next.reason,
    })
  }
}
