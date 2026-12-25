import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

/** 入口が確かめた、評価を操作する人と時刻。`permissions` は `permissions.ts` の名前で、この人が今持つものだけを渡す。 */
export type ReviewSession = Readonly<{
  actor: Readonly<{
    accountId: AccountIdValue["value"]
    employeeId: EmployeeId
    permissions: ReadonlySet<string>
  }>
  now: () => Date
}>
