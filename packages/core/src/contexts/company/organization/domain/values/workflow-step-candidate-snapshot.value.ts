import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

export type WorkflowStepCandidateSnapshot = Readonly<{
  employeeId: EmployeeId
  accountId: AccountIdValue["value"]
  source: "primary" | "escalation"
  selectorsJson: string
  eligibleFrom: string | null
  resolvedAt: string
}>
