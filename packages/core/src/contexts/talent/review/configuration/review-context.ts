import type { CompanyContext } from "@/contexts/company/workforce/configuration/company-context"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"
import type { EmployeeId } from "@/contexts/company/ledger/domain/definitions/workforce-id.definition"
import type { SystemReadAuthentication } from "@/contexts/system/identity/domain/definitions/system-read-authentication.definition"

export type ReviewContext = CompanyContext &
  Readonly<{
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
