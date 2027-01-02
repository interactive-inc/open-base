import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { WhistleblowingNoticeValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-notice.value"

type WhistleblowingNoticeContent =
  | { type: "attachment"; attachment_id: string; sha256: string }
  | { type: "text_hash"; sha256: string }
  | null

type RecordContext = Readonly<{ today: string; decidedByHuman: boolean }>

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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: WhistleblowingNoticeValue): WhistleblowingNoticeEntity {
    return new WhistleblowingNoticeEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      informedOn: command.informed_on,
      method: command.method,
      audience: command.audience,
      summary: command.summary,
      content: command.content,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 周知を記録する。 */
  static open(
    command: WhistleblowingNoticeValue,
    context: RecordContext,
  ): WhistleblowingNoticeEntity | ApplicationError {
    const notice = WhistleblowingNoticeEntity.from(command)

    return (
      notice.checkRecording(context) ??
      (notice.status === "recorded"
        ? notice
        : new ConflictError("whistleblowing_notice_status_invalid"))
    )
  }

  /** この版の次の版を記録する。 */
  change(
    command: WhistleblowingNoticeValue,
    context: RecordContext,
  ): WhistleblowingNoticeEntity | ApplicationError {
    const notice = WhistleblowingNoticeEntity.from(command)

    return (
      notice.checkRecording(context) ??
      (this.status === "voided"
        ? new ConflictError("whistleblowing_notice_status_invalid")
        : notice)
    )
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: WhistleblowingNoticeValue) {
    return sameJson(this, WhistleblowingNoticeEntity.from(command))
  }

  /** どの版にも共通の条件。記録するのは人の本人だけで、周知した日を会社の今日より後にしない。 */
  private checkRecording(context: RecordContext) {
    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_notice_human_required")
    }

    return this.informedOn > context.today
      ? new ConflictError("whistleblowing_notice_in_future")
      : null
  }
}
