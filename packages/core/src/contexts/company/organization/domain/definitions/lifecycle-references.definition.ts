import type { OrganizationUnitPeriod } from "@/contexts/company/organization/domain/definitions/organization-unit.definition"
import type { EmployeeId } from "@/contexts/company/ledger/domain/definitions/workforce-id.definition"

export type LifecycleDepartmentReference = OrganizationUnitPeriod

export type LifecycleEmployeeReference = {
  id: EmployeeId
  code: string
}
