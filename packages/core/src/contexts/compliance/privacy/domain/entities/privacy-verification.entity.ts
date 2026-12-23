import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { PrivacyVerificationValue } from "@open-base/core/compliance/privacy/domain/values/privacy-verification.value"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"

type PrivacyVerificationContext = Readonly<{
  /** 記録の前に読んだ、請求の最新の版。 */
  request: PrivacyRequestEntity
  now: Date
  /** 要求が人の本人から来たか。本人確認はAIに任せない。 */
  recordedByHuman: boolean
}>

type Props = Readonly<{
  id: string
  requestId: string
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
  readonly subject
  readonly method
  readonly result
  readonly verifiedAt
  readonly note

  private constructor(props: Props) {
    this.id = props.id
    this.requestId = props.requestId
    this.subject = props.subject
    this.method = props.method
    this.result = props.result
    this.verifiedAt = props.verifiedAt
    this.note = props.note
    Object.freeze(this)
  }

  static record(
    command: PrivacyVerificationValue,
    context: PrivacyVerificationContext,
  ): PrivacyVerificationEntity | ApplicationError {
    if (!context.recordedByHuman) {
      return new ForbiddenError("privacy_human_verification_required")
    }

    if (context.request.isClosed) {
      return new ConflictError("privacy_request_closed")
    }

    if (command.subject === "agent" && context.request.agent === null) {
      return new ConflictError("privacy_agent_absent")
    }

    if (Date.parse(command.verified_at) > context.now.getTime()) {
      return new ConflictError("privacy_verified_in_future")
    }

    return PrivacyVerificationEntity.from(command)
  }

  /** 送られた内容のとおりの記録。保存した記録を読み戻すときにも使う。 */
  static from(command: PrivacyVerificationValue) {
    return new PrivacyVerificationEntity({
      id: command.id,
      requestId: command.request_id,
      subject: command.subject,
      method: command.method,
      result: command.result,
      verifiedAt: command.verified_at,
      note: command.note,
    })
  }

  /** 同じ冪等キーで送られた内容が、この記録と同じか。 */
  isSameAs(command: PrivacyVerificationValue) {
    return sameJson(this, PrivacyVerificationEntity.from(command))
  }
}
