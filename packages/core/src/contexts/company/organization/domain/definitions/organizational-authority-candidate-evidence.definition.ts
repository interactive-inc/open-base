import type { OrganizationalAuthorityEvidence } from "@open-base/core/company/organization/domain/definitions/organizational-authority.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export type OrganizationalAuthorityCandidateEvidence = Readonly<{
  employeeId: EmployeeId
  evidence: OrganizationalAuthorityEvidence
}>
