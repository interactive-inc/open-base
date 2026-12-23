import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

/** 評価を操作する人と、操作の時刻。 */
export type ReviewSession = Readonly<{
  actor: Readonly<{
    accountId: AccountIdValue["value"]
    employeeId: EmployeeId
    authentication: SystemReadAuthentication
  }>
  now: () => Date
}>
