import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/domain/definitions/organization-unit.definition"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { periodContainsDate } from "@open-base/core/lib/period/half-open-period"
import { parentMapHasCycle } from "@open-base/core/lib/period/parent-map-has-cycle"

export function organizationUnitHierarchyHasCycleAt(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
  date: CalendarDate,
): boolean {
  const parents = new Map<OrganizationUnitId, OrganizationUnitId>()
  for (const period of periods) {
    if (periodContainsDate(period, date) && period.parentOrganizationUnitId !== null) {
      parents.set(period.organizationUnitId, period.parentOrganizationUnitId)
    }
  }
  return parentMapHasCycle(parents)
}
