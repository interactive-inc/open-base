import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

export type CompanyPersonnelSession = Readonly<{
  accountId: AccountIdValue["value"]
  employeeId: EmployeeId
  hasPermission(permission: string): boolean
}>
