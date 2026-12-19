import type {
  OrganizationalAuthorityProjection,
  OrganizationalAuthorityResponsibilityEvidence,
} from "@open-base/core/company/organization/domain/definitions/organizational-authority.definition"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function toOrganizationalAuthorityResponsibilityEvidence(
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
