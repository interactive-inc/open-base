import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { WhistleblowingReportRevisionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-report-revision.value"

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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: WhistleblowingReportRevisionValue): WhistleblowingReportRevisionEntity {
    return new WhistleblowingReportRevisionEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      status: command.status,
      outcome: command.outcome,
      reason: command.reason,
    })
  }

  /** 通報の版を足す。`current` は通報の今の状態で、版の無い通報は受付（`received`）。 */
  static record(
    command: WhistleblowingReportRevisionValue,
    context: Readonly<{
      current: "received" | WhistleblowingReportRevisionValue["status"]
      decidedByHuman: boolean
    }>,
  ): WhistleblowingReportRevisionEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    if (command.status === context.current) {
      return new ConflictError("whistleblowing_status_unchanged")
    }

    return WhistleblowingReportRevisionEntity.from(command)
  }

  /** 最後に終了した日を起点に、担当者が保管を見直す日を求める。消去の可否は判定しない。 */
  static retentionReview(closedOn: string, days: number, today: string) {
    const date = new Date(`${closedOn}T00:00:00Z`)

    date.setUTCDate(date.getUTCDate() + days)

    const on = date.toISOString().slice(0, 10)

    return { on, due: today >= on }
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: WhistleblowingReportRevisionValue) {
    return sameJson(this, WhistleblowingReportRevisionEntity.from(command))
  }
}
