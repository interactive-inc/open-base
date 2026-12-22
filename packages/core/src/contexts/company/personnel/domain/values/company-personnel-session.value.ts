import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type CompanyPersonnelSession = Readonly<{
  accountId: AccountId
  employeeId: EmployeeId
  hasPermission(permission: string): boolean
}>
