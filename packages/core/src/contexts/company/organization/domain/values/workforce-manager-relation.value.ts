import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type WorkforceManagerRelation = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId
}>
