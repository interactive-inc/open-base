import {
  whistleblowingReportRevisionSchema,
  whistleblowingSubmissionSchema,
  type WhistleblowingReportRevision,
  type WhistleblowingStatus,
  type WhistleblowingSubmission,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"

export type WhistleblowingReportFailure =
  | "whistleblowing_status_unchanged"
  | "whistleblowing_human_handler_required"

/**
 * 受け付けた通報。中身は受け付けたまま変えない。送った人のアカウント、主体、セッション、IPアドレスは持たない。
 */
export class WhistleblowingReportEntity {
  private constructor(readonly submission: Readonly<WhistleblowingSubmission>) {
    Object.freeze(this)
  }

  static receive(input: WhistleblowingSubmission): WhistleblowingReportEntity {
    return new WhistleblowingReportEntity(
      Object.freeze(whistleblowingSubmissionSchema.parse(input)),
    )
  }
}

/**
 * 担当者が足す通報の版。受付から調査中か終了へ進め、終了から調査中へ戻せる。同じ状態を続けて記録しない。
 * 版を足せるのは人の本人だけ。
 */
export class WhistleblowingReportRevisionEntity {
  private constructor(readonly snapshot: Readonly<WhistleblowingReportRevision>) {
    Object.freeze(this)
  }

  static change(
    current: WhistleblowingStatus,
    input: WhistleblowingReportRevision,
    context: Readonly<{ decidedByHuman: boolean }>,
  ): WhistleblowingReportRevisionEntity | WhistleblowingReportFailure {
    const next = Object.freeze(whistleblowingReportRevisionSchema.parse(input))
    if (!context.decidedByHuman) return "whistleblowing_human_handler_required"
    if (next.status === current) return "whistleblowing_status_unchanged"
    return new WhistleblowingReportRevisionEntity(next)
  }
}
