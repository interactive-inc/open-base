import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"

/** 評価を操作する人と、操作の時刻。 */
export type ReviewSession = Readonly<{
  actor: Readonly<{
    accountId: AccountId
    employeeId: EmployeeId
    authentication: SystemReadAuthentication
  }>
  now: () => Date
}>
