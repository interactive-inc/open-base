import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"

/** ある日の上長の関係と、それを記録した台帳の版。 */
export type ManagementRelation = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId
  organizationUnitId: OrganizationUnitId
  reportingRelationId: string
  reportingRelationRevision: number
}>
