import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"

type Props = Readonly<{
  version: RevenueScheduleChangeValue
  journalLinks?: readonly { month: string; revision: number; entry_id: string }[] | undefined
}>

/**
 * 売上の計上の一件。元の記録と相手は最初の版から変えない。月の合計は総額を超えない。計上済みの月は、予定に戻すまで変えない。
 * 計上した日は記録する日より後にしない。先の日を受けると、まだ来ていない月の売上を、計上済みに数えるため。
 */
export class RevenueScheduleEntity {
  readonly version
  readonly journalLinks

  constructor(props: Props) {
    this.version = props.version
    this.journalLinks = props.journalLinks ?? []
    Object.freeze(this)
  }

  /** 最初の版。途中から記録する取引のために、計上済みの月を含めてよい。 */
  static open(command: RevenueScheduleChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("revenue_schedule_revision_conflict")
    }

    if (command.change.type !== "planned") {
      return new ConflictError("invalid_revenue_schedule_transition")
    }

    return RevenueScheduleEntity.accept(command, today)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 売上を持つか。総額が0の計上は、売上を持たない。 */
  get holdsRevenue() {
    return this.version.total_minor > 0
  }

  /** 計上済みの月の合計。 */
  get recordedMinor() {
    return (this.version.recorded?.lines ?? []).reduce((sum, line) => sum + line.amount_minor, 0)
  }

  /** 総額のうち、まだどの月にも割り振っていない額。 */
  get unscheduledMinor() {
    return this.version.total_minor - Number(this.version.scheduledTotal)
  }

  /** 次の版。 */
  change(command: RevenueScheduleChangeValue, today: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("revenue_schedule_revision_conflict")
    }

    if (!command.hasSameOrigin(this.version)) {
      return new ConflictError("revenue_schedule_origin_fixed")
    }

    return this.checkLines(command) ?? RevenueScheduleEntity.accept(command, today)
  }

  /** 月の変え方が、版の種類（`change`）に合うか。合わなければ断る理由を返す。 */
  private checkLines(command: RevenueScheduleChangeValue) {
    switch (command.change.type) {
      case "planned":
        return new ConflictError("invalid_revenue_schedule_transition")
      case "revised":
        return sameJson(command.recorded, this.version.recorded)
          ? null
          : new ConflictError("revenue_schedule_recorded_month_fixed")
      case "recorded":
        return command.isMoveOf(this.version, "planned", "recorded")
          ? null
          : new ConflictError("invalid_revenue_schedule_transition")
      case "reopened":
        return command.isMoveOf(this.version, "recorded", "planned")
          ? null
          : new ConflictError("invalid_revenue_schedule_transition")
    }
  }

  private static accept(command: RevenueScheduleChangeValue, today: string) {
    if (command.isRecordedAfter(today)) {
      return new ConflictError("revenue_schedule_recorded_in_future")
    }

    if (command.scheduledTotal > BigInt(command.total_minor)) {
      return new ConflictError("revenue_schedule_total_exceeded")
    }

    return new RevenueScheduleEntity({ version: command })
  }
}
