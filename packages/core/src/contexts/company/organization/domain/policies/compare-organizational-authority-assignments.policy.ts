import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function compareOrganizationalAuthorityAssignments(
  left: OrgAssignmentPeriod,
  right: OrgAssignmentPeriod,
): number {
  return (
    String(left.managerEmployeeId).localeCompare(String(right.managerEmployeeId)) ||
    left.organizationUnitId.localeCompare(right.organizationUnitId) ||
    left.periodId.localeCompare(right.periodId)
  )
}
