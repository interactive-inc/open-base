import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"
import type { EmployeeId } from "@/contexts/company/ledger/domain/definitions/workforce-id.definition"

export type CompanyPersonnelSession = Readonly<{
  accountId: AccountId
  employeeId: EmployeeId
  hasPermission(permission: string): boolean
}>
