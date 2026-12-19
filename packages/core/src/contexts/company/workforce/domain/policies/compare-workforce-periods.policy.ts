import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"

export function compareWorkforcePeriods(
  left: { startsOn: CalendarDate; periodId: string },
  right: { startsOn: CalendarDate; periodId: string },
): number {
  return left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId)
}
