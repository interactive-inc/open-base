import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export type WorkforceManagerRelation = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId
}>
