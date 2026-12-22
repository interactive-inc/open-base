import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/lib/organization-unit"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type LifecycleDepartmentReference = OrganizationUnitPeriod

export type LifecycleEmployeeReference = {
  id: EmployeeId
  code: string
}
