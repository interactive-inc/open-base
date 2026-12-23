import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"

/** 組織の単位に対して負う責任の期間。 */
export type OrgResponsibilityPeriod = WorkforcePeriod &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
    organizationUnitId: OrganizationUnitId
    responsibilityType: OrgResponsibilityTypeValue["type"]
  }>
