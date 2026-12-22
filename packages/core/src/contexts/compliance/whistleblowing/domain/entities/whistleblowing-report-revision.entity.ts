import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  WhistleblowingReportRevisionValue,
  type WhistleblowingReportRevision,
  type WhistleblowingStatus,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-report-revision.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  status: "investigating" | "closed"
  outcome: "other" | "corrected" | "no_violation_found" | "not_investigated" | null
  reason: string
}>

/**
 * 担当者が足す通報の版。受付から調査中か終了へ進め、終了から調査中へ戻せる。同じ状態を続けて記録しない。
 * 版を足せるのは人の本人だけ。
 */
export class WhistleblowingReportRevisionEntity {
  readonly id
  readonly baseRevision
  readonly status
  readonly outcome
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.status = props.status
    this.outcome = props.outcome
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    current: WhistleblowingStatus,
    input: WhistleblowingReportRevision,
    context: Readonly<{ decidedByHuman: boolean }>,
  ): WhistleblowingReportRevisionEntity | ApplicationError {
    const next = new WhistleblowingReportRevisionValue(input)

    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    if (next.status === current) {
      return new ConflictError("whistleblowing_status_unchanged")
    }

    return new WhistleblowingReportRevisionEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      status: next.status,
      outcome: next.outcome,
      reason: next.reason,
    })
  }
}
