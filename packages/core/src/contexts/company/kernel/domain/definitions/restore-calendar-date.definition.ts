import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { InvalidCalendarDateError } from "@open-base/core/company/kernel/domain/errors"
import { isCalendarDate } from "@open-base/core/company/kernel/domain/definitions/is-calendar-date.definition"

export function restoreCalendarDate(value: string): CalendarDate {
  if (!isCalendarDate(value)) throw new InvalidCalendarDateError()
  return value
}
