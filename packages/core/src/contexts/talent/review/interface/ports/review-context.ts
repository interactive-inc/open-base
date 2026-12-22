import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"

export type ReviewContext = Context & ReviewSession

export type ReviewSession = Readonly<{
  actor: Readonly<{
    accountId: AccountId
    employeeId: EmployeeId
    authentication: SystemReadAuthentication
  }>
  now: () => Date
}>
export type ReviewCommand = Readonly<{
  idempotencyKey: string
  digest: string
  reason: string
  operation: string
  detail: unknown
}>
