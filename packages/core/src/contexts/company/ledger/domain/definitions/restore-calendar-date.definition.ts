import type { CalendarDate } from "@/contexts/company/ledger/domain/definitions/calendar-date.definition"
import { InvalidCalendarDateError } from "@/contexts/company/ledger/domain/errors"
import { isCalendarDate } from "@/contexts/company/ledger/domain/definitions/is-calendar-date.definition"

export function restoreCalendarDate(value: string): CalendarDate {
  if (!isCalendarDate(value)) throw new InvalidCalendarDateError()
  return value
}
