import type { CalendarDate } from "@/contexts/company/kernel/domain/definitions/calendar-date.definition"
import { InvalidCalendarDateError } from "@/contexts/company/kernel/domain/errors"
import { isCalendarDate } from "@/contexts/company/kernel/domain/definitions/is-calendar-date.definition"

export function restoreCalendarDate(value: string): CalendarDate {
  if (!isCalendarDate(value)) throw new InvalidCalendarDateError()
  return value
}
