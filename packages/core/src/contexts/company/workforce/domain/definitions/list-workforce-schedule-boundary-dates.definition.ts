import type { CalendarDate } from "@/contexts/company/ledger/domain/definitions/calendar-date.definition"
import type { WorkforceLifecycleSchedule } from "@/contexts/company/workforce/domain/definitions/workforce-schedule.definition"

export function listWorkforceScheduleBoundaryDates(
  schedules: ReadonlyArray<WorkforceLifecycleSchedule>,
): ReadonlyArray<CalendarDate> {
  const dates = schedules.flatMap((schedule) =>
    [
      ...schedule.employments,
      ...schedule.statuses,
      ...schedule.assignments,
      ...schedule.responsibilities,
    ].flatMap((period) => [period.startsOn, ...(period.endsOn === null ? [] : [period.endsOn])]),
  )
  return [...new Set(dates)].sort()
}
