import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/domain/definitions/organization-unit.definition"

export function listOrganizationUnitBoundaryDates(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): ReadonlyArray<CalendarDate> {
  return [
    ...new Set(
      periods.flatMap((period) => [
        period.startsOn,
        ...(period.endsOn === null ? [] : [period.endsOn]),
      ]),
    ),
  ].sort()
}
