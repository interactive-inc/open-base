import type {
  OrganizationalAuthorityManagementEdgeEvidence,
  OrganizationalAuthorityProjection,
} from "@open-base/core/company/organization/domain/definitions/organizational-authority.definition"
import { toOrganizationalAuthorityAssignmentEvidence } from "@open-base/core/company/organization/domain/policies/to-organizational-authority-assignment-evidence.policy"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export function toOrganizationalAuthorityManagementEdgeEvidence(
  assignment: OrgAssignmentPeriod,
  managerEmployeeId: EmployeeId,
  asOf: OrganizationalAuthorityProjection["snapshot"]["asOf"],
): OrganizationalAuthorityManagementEdgeEvidence {
  return {
    ...toOrganizationalAuthorityAssignmentEvidence(assignment, asOf),
    managerEmployeeId,
  }
}
