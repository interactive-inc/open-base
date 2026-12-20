import {
  whistleblowingNoticeSchema,
  type WhistleblowingNotice,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"

export type WhistleblowingNoticeFailure =
  | "whistleblowing_notice_human_required"
  | "whistleblowing_notice_in_future"
  | "whistleblowing_notice_status_invalid"

/**
 * 窓口と担当者を労働者等に周知した記録の版（法11条2項、指針の第4の3(3)）。最初の版は記録済みで、取り消した記録には
 * 版を足さない。周知した日を会社の今日より後にしない。記録するのは人の本人だけ。
 */
export class WhistleblowingNoticeEntity {
  private constructor(readonly snapshot: Readonly<WhistleblowingNotice>) {
    Object.freeze(this)
  }

  static change(
    current: WhistleblowingNotice | null,
    input: WhistleblowingNotice,
    context: Readonly<{ today: string; decidedByHuman: boolean }>,
  ): WhistleblowingNoticeEntity | WhistleblowingNoticeFailure {
    const next = Object.freeze(whistleblowingNoticeSchema.parse(input))
    if (!context.decidedByHuman) return "whistleblowing_notice_human_required"
    if (next.informed_on > context.today) return "whistleblowing_notice_in_future"
    if (current === null ? next.status !== "recorded" : current.status === "voided")
      return "whistleblowing_notice_status_invalid"
    return new WhistleblowingNoticeEntity(next)
  }
}
