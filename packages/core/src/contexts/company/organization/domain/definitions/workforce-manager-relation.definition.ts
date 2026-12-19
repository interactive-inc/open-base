import type { EmployeeId } from "@/contexts/company/ledger/domain/definitions/workforce-id.definition"

export type WorkforceManagerRelation = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId
}>
