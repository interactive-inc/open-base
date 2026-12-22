import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  WhistleblowingNoticeValue,
  type WhistleblowingNotice,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-notice.value"

type WhistleblowingNoticeContent =
  | { type: "attachment"; attachment_id: string; sha256: string }
  | { type: "text_hash"; sha256: string }
  | null

type Props = Readonly<{
  id: string
  baseRevision: number
  informedOn: string
  method: "other" | "posting" | "email" | "meeting" | "training" | "regulation"
  audience: string
  summary: string
  content: WhistleblowingNoticeContent
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 窓口と担当者を労働者等に周知した記録の版（法11条2項、指針の第4の3(3)）。最初の版は記録済みで、取り消した記録には
 * 版を足さない。周知した日を会社の今日より後にしない。記録するのは人の本人だけ。
 */
export class WhistleblowingNoticeEntity {
  readonly id
  readonly baseRevision
  readonly informedOn
  readonly method
  readonly audience
  readonly summary
  readonly content
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.informedOn = props.informedOn
    this.method = props.method
    this.audience = props.audience
    this.summary = props.summary
    this.content = props.content
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    current: WhistleblowingNotice | null,
    input: WhistleblowingNotice,
    context: Readonly<{ today: string; decidedByHuman: boolean }>,
  ): WhistleblowingNoticeEntity | ApplicationError {
    const next = new WhistleblowingNoticeValue(input)

    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_notice_human_required")
    }

    if (next.informed_on > context.today) {
      return new ConflictError("whistleblowing_notice_in_future")
    }

    if (current === null ? next.status !== "recorded" : current.status === "voided") {
      return new ConflictError("whistleblowing_notice_status_invalid")
    }

    return new WhistleblowingNoticeEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      informedOn: next.informed_on,
      method: next.method,
      audience: next.audience,
      summary: next.summary,
      content: next.content,
      status: next.status,
      reason: next.reason,
    })
  }
}
