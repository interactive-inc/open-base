import {
  type WorkforcePeriodVersion,
  type EmploymentPeriod,
  type WorkforceLifecycleSchedule,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import {
  type CalendarDate,
  CalendarDateValue,
} from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"

function activeWorkforcePeriods<TPeriod extends WorkforcePeriodVersion>(
  periods: ReadonlyArray<TPeriod>,
): ReadonlyArray<TPeriod> {
  return periods.filter((period) => !period.isVoid)
}

function compareWorkforcePeriods(
  this: void,
  left: { startsOn: CalendarDate; periodId: string },
  right: { startsOn: CalendarDate; periodId: string },
): number {
  return left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId)
}

function findWorkforceEmployment(
  schedule: WorkforceLifecycleSchedule,
  employmentId: string,
): EmploymentPeriod | undefined {
  return activeWorkforcePeriods(schedule.employments).find(
    (employment) =>
      employment.employmentId === employmentId && employment.employeeId === schedule.employeeId,
  )
}

function isCanonicalWorkforcePeriod(period: WorkforcePeriodVersion): boolean {
  return (
    Number.isSafeInteger(period.revision) &&
    period.revision >= 1 &&
    Number.isSafeInteger(period.recordedAt) &&
    period.recordedAt >= 0 &&
    CalendarDateValue.isValid(period.startsOn) &&
    (period.endsOn === null ||
      (CalendarDateValue.isValid(period.endsOn) && period.startsOn < period.endsOn))
  )
}

function isWorkforceScheduleActiveAt(
  schedule: WorkforceLifecycleSchedule,
  date: CalendarDate,
): boolean {
  return activeWorkforcePeriods(schedule.statuses).some(
    (status) =>
      (status.status === "ACTIVE" || status.status === "ON_LEAVE") &&
      new HalfOpenPeriod(status).containsDate(date),
  )
}

function listWorkforceScheduleBoundaryDates(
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

export const workforcePeriod = Object.freeze({
  activeWorkforcePeriods,
  compareWorkforcePeriods,
  findWorkforceEmployment,
  isCanonicalWorkforcePeriod,
  isWorkforceScheduleActiveAt,
  listWorkforceScheduleBoundaryDates,
})
