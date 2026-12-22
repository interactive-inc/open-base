import type { OrganizationalAuthorityEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type OrganizationalAuthorityCandidateEvidence = Readonly<{
  employeeId: EmployeeId
  evidence: OrganizationalAuthorityEvidence
}>
