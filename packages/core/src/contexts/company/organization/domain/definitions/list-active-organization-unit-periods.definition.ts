import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/domain/definitions/organization-unit.definition"

export function listActiveOrganizationUnitPeriods(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): ReadonlyArray<OrganizationUnitPeriod> {
  return periods.filter((period) => !period.isVoid)
}
