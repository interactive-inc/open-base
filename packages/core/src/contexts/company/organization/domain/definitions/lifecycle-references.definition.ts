import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/domain/definitions/organization-unit.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export type LifecycleDepartmentReference = OrganizationUnitPeriod

export type LifecycleEmployeeReference = {
  id: EmployeeId
  code: string
}
