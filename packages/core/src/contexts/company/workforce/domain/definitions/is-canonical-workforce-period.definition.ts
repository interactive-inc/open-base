import { isCalendarDate } from "@open-base/core/company/kernel/domain/definitions/is-calendar-date.definition"
import type { WorkforcePeriodVersion } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function isCanonicalWorkforcePeriod(period: WorkforcePeriodVersion): boolean {
  return (
    Number.isSafeInteger(period.revision) &&
    period.revision >= 1 &&
    Number.isSafeInteger(period.recordedAt) &&
    period.recordedAt >= 0 &&
    isCalendarDate(period.startsOn) &&
    (period.endsOn === null || (isCalendarDate(period.endsOn) && period.startsOn < period.endsOn))
  )
}
