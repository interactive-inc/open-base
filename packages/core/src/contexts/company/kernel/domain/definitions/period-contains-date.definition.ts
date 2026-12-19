import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"

/** 半開区間 [startsOn, endsOn) に暦日が含まれるか判定する。 */
export function periodContainsDate(
  period: Readonly<{ startsOn: string; endsOn: string | null }>,
  date: CalendarDate,
): boolean {
  return period.startsOn <= date && (period.endsOn === null || date < period.endsOn)
}
