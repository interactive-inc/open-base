import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  PRIVACY_NON_COMPLIANCE_STATUSES,
  privacyRequestCommandSchema,
  type PrivacyNonComplianceStatus,
  type PrivacyRequestCommand,
  type PrivacyRequestStatus,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import {
  canTransitionPrivacyRequest,
  isPrivacyRequestFinal,
  PRIVACY_RESPONDING_STATUSES,
} from "@open-base/core/compliance/privacy/domain/privacy-transition"
import { privacyApprovalPayloadOf } from "@open-base/core/compliance/privacy/domain/privacy-approval"

export type PrivacyRequestFailure =
  | "privacy_revision_conflict"
  | "privacy_status_invalid"
  | "privacy_received_in_future"
  | "privacy_content_fixed"
  | "privacy_transition_invalid"
  | "privacy_response_invalid"
  | "privacy_proposal_invalid"
  | "privacy_identity_unverified"
  | "privacy_human_decision_required"
  | "privacy_proposal_mismatch"
  | "privacy_approval_invalid"

/** 応じない部分を含む終わり方か。 */
export function isNonCompliance(
  status: PrivacyRequestStatus,
): status is PrivacyNonComplianceStatus {
  return (PRIVACY_NON_COMPLIANCE_STATUSES as ReadonlyArray<PrivacyRequestStatus>).includes(status)
}

/** 本人が答えを受け取る終わり方か。取り下げは含まない。 */
export function isDecision(status: PrivacyRequestStatus) {
  return status !== "withdrawn" && isPrivacyRequestFinal(status)
}

export type PrivacyRequestDecisionContext = Readonly<{
  now: Date
  /** 請求者と、代理人がいれば代理人の、最後の本人確認が確認済みか。 */
  verified: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 応じない部分を含めて終えるときに、合成側が確かめたSystemの承認。 */
  approval: ApprovedSubmission | null
}>

/** 版の形の規則。状態と、案と応答の組み合わせ。 */
function shapeFailure(next: PrivacyRequestCommand): PrivacyRequestFailure | null {
  const final = isPrivacyRequestFinal(next.status)
  if (next.proposal !== null && final) return "privacy_proposal_invalid"
  if (!isDecision(next.status)) return next.response === null ? null : "privacy_response_invalid"
  const response = next.response
  if (response === null) return "privacy_response_invalid"
  if (isNonCompliance(next.status))
    return response.non_compliance_reason !== null && response.application_number !== null
      ? null
      : "privacy_response_invalid"
  return response.non_compliance_reason === null && response.application_number === null
    ? null
    : "privacy_response_invalid"
}

/**
 * 個人情報の請求の版。最初の版は受付（received）で、種類、請求者、代理人、受け付けた日時は変えない。状態は
 * `canTransitionPrivacyRequest` の範囲で進める。対応済み、一部の対応、拒否は人が本人のセッションで記録し、対応済みと
 * 一部の対応は本人確認を済ませてから記録する。一部の対応と拒否は、前の版に書いた案と同じ終わり方と理由で、その版の
 * Systemの承認を付けて記録する。
 */
export class PrivacyRequestEntity {
  private constructor(readonly snapshot: Readonly<PrivacyRequestCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: PrivacyRequestCommand | null,
    input: PrivacyRequestCommand,
    context: PrivacyRequestDecisionContext,
  ): PrivacyRequestEntity | PrivacyRequestFailure {
    const next = Object.freeze(privacyRequestCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "privacy_revision_conflict"
    const shape = shapeFailure(next)
    if (shape) return shape
    if (!previous) {
      if (next.status !== "received") return "privacy_status_invalid"
      if (Date.parse(next.received_at) > context.now.getTime()) return "privacy_received_in_future"
      return new PrivacyRequestEntity(next)
    }
    if (
      previous.id !== next.id ||
      previous.kind !== next.kind ||
      previous.received_at !== next.received_at ||
      JSON.stringify(previous.requester) !== JSON.stringify(next.requester) ||
      JSON.stringify(previous.agent) !== JSON.stringify(next.agent)
    )
      return "privacy_content_fixed"
    if (!canTransitionPrivacyRequest(previous.status, next.status))
      return "privacy_transition_invalid"
    if (isDecision(next.status) && !context.decidedByHuman) return "privacy_human_decision_required"
    if (PRIVACY_RESPONDING_STATUSES.includes(next.status) && !context.verified)
      return "privacy_identity_unverified"
    if (isNonCompliance(next.status)) {
      const proposal = previous.proposal
      if (
        proposal === null ||
        proposal.status !== next.status ||
        proposal.non_compliance_reason !== next.response?.non_compliance_reason
      )
        return "privacy_proposal_mismatch"
      const payload = privacyApprovalPayloadOf(previous)
      if (
        !payload ||
        !context.approval?.matches(next.response?.application_number ?? undefined, payload)
      )
        return "privacy_approval_invalid"
    }
    return new PrivacyRequestEntity(next)
  }
}
