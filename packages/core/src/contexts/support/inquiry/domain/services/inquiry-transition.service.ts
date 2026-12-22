import { type InquiryStatus } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"

export class InquiryTransitionService {
  /**
   * 状態から進める先。同じ状態のまま担当者や相手の区分だけを変える版は、終了の間を除いて足せる。終了した問い合わせは
   * 再開だけができ、再開した後は新規と同じく進める。解決した問い合わせは、終えるか再開する。
   */
  private static readonly NEXT: Readonly<Record<InquiryStatus, ReadonlyArray<InquiryStatus>>> = {
    new: ["in_progress", "waiting_on_customer", "resolved", "closed"],
    in_progress: ["waiting_on_customer", "resolved", "closed"],
    waiting_on_customer: ["in_progress", "resolved", "closed"],
    resolved: ["closed", "reopened"],
    closed: ["reopened"],
    reopened: ["in_progress", "waiting_on_customer", "resolved", "closed"],
  }

  /** 前の状態から次の状態へ進めるか。終了の間は同じ状態の版も足せない。 */
  canTransitionInquiry(from: InquiryStatus, to: InquiryStatus) {
    if (from === to) {
      return from !== "closed"
    }

    return InquiryTransitionService.NEXT[from].includes(to)
  }
}
