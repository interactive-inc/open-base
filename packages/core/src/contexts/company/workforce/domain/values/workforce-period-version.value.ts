import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"

type Props = WorkforcePeriod

/** 読み取った期間の一つの版。版の番号、記録の時刻、日付の正しさを確かめる。 */
export class WorkforcePeriodVersionValue {
  readonly periodId
  readonly revision
  readonly startsOn
  readonly endsOn
  readonly isVoid
  readonly recordedByActionId
  readonly recordedAt

  constructor(props: Props) {
    this.periodId = props.periodId
    this.revision = props.revision
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.isVoid = props.isVoid
    this.recordedByActionId = props.recordedByActionId
    this.recordedAt = props.recordedAt
    Object.freeze(this)
  }

  /** 版の番号と記録の時刻が正しく、一日以上続く期間か。読み取った行が壊れていないかを、利用側が確かめる。 */
  get isCanonical(): boolean {
    return (
      Number.isSafeInteger(this.revision) &&
      this.revision >= 1 &&
      Number.isSafeInteger(this.recordedAt) &&
      this.recordedAt >= 0 &&
      CalendarDateValue.isValid(this.startsOn) &&
      (this.endsOn === null ||
        (CalendarDateValue.isValid(this.endsOn) && this.startsOn < this.endsOn))
    )
  }
}
