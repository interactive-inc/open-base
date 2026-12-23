import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"

/** 組織の単位への所属の期間。主務は同じ日に一つだけ、兼務はいくつでも持てる。 */
export type OrgAssignmentPeriod = WorkforcePeriod &
  Readonly<{
    employmentId: EmploymentId
    employeeId: EmployeeId
    organizationUnitId: OrganizationUnitId
    assignmentType: "PRIMARY" | "CONCURRENT"
    positionTitle: string | null
    managerEmployeeId: EmployeeId | null
  }>
