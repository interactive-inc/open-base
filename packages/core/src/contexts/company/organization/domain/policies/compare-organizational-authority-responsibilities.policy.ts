import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function compareOrganizationalAuthorityResponsibilities(
  left: OrgResponsibilityPeriod,
  right: OrgResponsibilityPeriod,
): number {
  return (
    left.employeeId.localeCompare(right.employeeId) ||
    left.organizationUnitId.localeCompare(right.organizationUnitId) ||
    left.responsibilityType.localeCompare(right.responsibilityType) ||
    left.periodId.localeCompare(right.periodId)
  )
}
