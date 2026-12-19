import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export type CompanyPersonnelSession = Readonly<{
  accountId: AccountId
  employeeId: EmployeeId
  hasPermission(permission: string): boolean
}>
