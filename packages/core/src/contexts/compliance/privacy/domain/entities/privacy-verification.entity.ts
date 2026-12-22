import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  PrivacyVerificationValue,
  type PrivacyVerificationChange,
} from "@open-base/core/compliance/privacy/domain/values/privacy-verification.value"
import { type PrivacyRequestStatus } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { privacyTransitionRules } from "@open-base/core/compliance/privacy/lib/privacy-transition-rules"

type PrivacyVerificationContext = Readonly<{
  requestRevision: number
  status: PrivacyRequestStatus
  hasAgent: boolean
  now: Date
  /** 要求が人の本人から来たか。本人確認はAIに任せない。 */
  recordedByHuman: boolean
}>

type Props = Readonly<{
  id: string
  requestId: string
  /** 記録の前に読んだ請求の版。 */
  requestRevision: number
  subject: "requester" | "agent"
  method:
    | "other"
    | "in_person_document"
    | "mailed_document"
    | "registered_account"
    | "registered_phone_callback"
  result: "verified" | "failed"
  verifiedAt: string
  note: string | null
}>

/**
 * 本人確認の記録。人が本人のセッションで、終えていない請求に足す。代理人の確認は代理人のいる請求に限る。確認した
 * 日時は今より後にしない。結果は人の判断をそのまま残し、書類の真偽を判定しない。
 */
export class PrivacyVerificationEntity {
  readonly id
  readonly requestId
  readonly requestRevision
  readonly subject
  readonly method
  readonly result
  readonly verifiedAt
  readonly note

  private constructor(props: Props) {
    this.id = props.id
    this.requestId = props.requestId
    this.requestRevision = props.requestRevision
    this.subject = props.subject
    this.method = props.method
    this.result = props.result
    this.verifiedAt = props.verifiedAt
    this.note = props.note
    Object.freeze(this)
  }

  static record(
    input: PrivacyVerificationChange,
    context: PrivacyVerificationContext,
  ): PrivacyVerificationEntity | ApplicationError {
    const next = new PrivacyVerificationValue(input)

    if (!context.recordedByHuman) {
      return new ForbiddenError("privacy_human_verification_required")
    }

    if (privacyTransitionRules.isPrivacyRequestFinal(context.status)) {
      return new ConflictError("privacy_request_closed")
    }

    if (next.subject === "agent" && !context.hasAgent) {
      return new ConflictError("privacy_agent_absent")
    }

    if (Date.parse(next.verified_at) > context.now.getTime()) {
      return new ConflictError("privacy_verified_in_future")
    }

    return new PrivacyVerificationEntity({
      id: next.id,
      requestId: next.request_id,
      requestRevision: context.requestRevision,
      subject: next.subject,
      method: next.method,
      result: next.result,
      verifiedAt: next.verified_at,
      note: next.note,
    })
  }
}
