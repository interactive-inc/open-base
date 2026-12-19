import { activeWorkforcePeriods } from "@open-base/core/company/workforce/domain/policies/active-workforce-periods.policy"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { periodContainsDate } from "@open-base/core/company/kernel/domain/definitions/period-contains-date.definition"
import type { WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function isWorkforceScheduleActiveAt(
  schedule: WorkforceLifecycleSchedule,
  date: CalendarDate,
): boolean {
  return activeWorkforcePeriods(schedule.statuses).some(
    (status) =>
      (status.status === "ACTIVE" || status.status === "ON_LEAVE") &&
      periodContainsDate(status, date),
  )
}
