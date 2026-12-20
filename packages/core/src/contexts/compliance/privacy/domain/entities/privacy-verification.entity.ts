import {
  privacyVerificationCommandSchema,
  type PrivacyRequestStatus,
  type PrivacyVerificationCommand,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { isPrivacyRequestFinal } from "@open-base/core/compliance/privacy/domain/privacy-transition"

export type PrivacyVerificationFailure =
  | "privacy_request_closed"
  | "privacy_agent_absent"
  | "privacy_verified_in_future"
  | "privacy_human_verification_required"

export type PrivacyVerificationContext = Readonly<{
  status: PrivacyRequestStatus
  hasAgent: boolean
  now: Date
  /** 要求が人の本人から来たか。本人確認はAIに任せない。 */
  recordedByHuman: boolean
}>

/**
 * 本人確認の記録。人が本人のセッションで、終えていない請求に足す。代理人の確認は代理人のいる請求に限る。確認した
 * 日時は今より後にしない。結果は人の判断をそのまま残し、書類の真偽を判定しない。
 */
export class PrivacyVerificationEntity {
  private constructor(readonly snapshot: Readonly<PrivacyVerificationCommand>) {
    Object.freeze(this)
  }

  static record(
    input: PrivacyVerificationCommand,
    context: PrivacyVerificationContext,
  ): PrivacyVerificationEntity | PrivacyVerificationFailure {
    const next = Object.freeze(privacyVerificationCommandSchema.parse(input))
    if (!context.recordedByHuman) return "privacy_human_verification_required"
    if (isPrivacyRequestFinal(context.status)) return "privacy_request_closed"
    if (next.subject === "agent" && !context.hasAgent) return "privacy_agent_absent"
    if (Date.parse(next.verified_at) > context.now.getTime()) return "privacy_verified_in_future"
    return new PrivacyVerificationEntity(next)
  }
}
