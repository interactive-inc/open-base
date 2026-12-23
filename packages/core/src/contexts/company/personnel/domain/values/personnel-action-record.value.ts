import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { PersonnelActionKind } from "@open-base/core/company/employment/domain/values/personnel-action-kind.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"

/** 追記した人事発令の一件。誰がいつ、申請と直接の入力のどちらで記録したかを持つ。 */
export type PersonnelActionRecord = {
  id: string
  employeeId: EmployeeId
  kind: PersonnelActionKind
  eventOn: string
  recordedAt: number
  recordedByAccountId: AccountIdValue["value"] | null
  requestedByEmployeeId: EmployeeId | null
  sourceType: "application" | "direct" | "system"
  sourceApplicationId: number | null
  correctsActionId: string | null
  operationId: string
  payloadFingerprint: string
  summary: PersonnelActionSummaryValue["detail"]
}
