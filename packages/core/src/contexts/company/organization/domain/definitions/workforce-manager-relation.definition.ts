import type { EmployeeId } from "@/contexts/company/kernel/domain/definitions/workforce-id.definition"

export type WorkforceManagerRelation = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId
}>
