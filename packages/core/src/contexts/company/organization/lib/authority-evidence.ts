import {
  type OrganizationalAuthorityAssignmentEvidence,
  type OrganizationalAuthorityProjection,
  type OrganizationalAuthorityManagementEdgeEvidence,
  type OrganizationalAuthorityResponsibilityEvidence,
} from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import {
  type OrgAssignmentPeriod,
  type OrgResponsibilityPeriod,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

function toOrganizationalAuthorityAssignmentEvidence(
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

function toOrganizationalAuthorityManagementEdgeEvidence(
  assignment: OrgAssignmentPeriod,
  managerEmployeeId: EmployeeId,
  asOf: OrganizationalAuthorityProjection["snapshot"]["asOf"],
): OrganizationalAuthorityManagementEdgeEvidence {
  return {
    ...toOrganizationalAuthorityAssignmentEvidence(assignment, asOf),
    managerEmployeeId,
  }
}

function toOrganizationalAuthorityResponsibilityEvidence(
  responsibility: OrgResponsibilityPeriod,
  asOf: OrganizationalAuthorityProjection["snapshot"]["asOf"],
): OrganizationalAuthorityResponsibilityEvidence {
  return {
    employeeId: responsibility.employeeId,
    organizationUnitId: responsibility.organizationUnitId,
    responsibilityType: responsibility.responsibilityType,
    responsibilityPeriodId: responsibility.periodId,
    responsibilityRevision: responsibility.revision,
    asOf,
  }
}

export const authorityEvidence = Object.freeze({
  toOrganizationalAuthorityAssignmentEvidence,
  toOrganizationalAuthorityManagementEdgeEvidence,
  toOrganizationalAuthorityResponsibilityEvidence,
})
