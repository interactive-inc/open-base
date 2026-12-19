import type {
  OrganizationalAuthorityAssignmentEvidence,
  OrganizationalAuthorityProjection,
} from "@open-base/core/company/organization/domain/definitions/organizational-authority.definition"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function toOrganizationalAuthorityAssignmentEvidence(
  assignment: OrgAssignmentPeriod,
  asOf: OrganizationalAuthorityProjection["snapshot"]["asOf"],
): OrganizationalAuthorityAssignmentEvidence {
  return {
    employeeId: assignment.employeeId,
    managerEmployeeId: assignment.managerEmployeeId,
    organizationUnitId: assignment.organizationUnitId,
    assignmentPeriodId: assignment.periodId,
    assignmentRevision: assignment.revision,
    asOf,
  }
}
