import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

export type WorkflowStepCandidateSnapshot<
  Person extends string = EmployeeId,
  Account extends string = AccountIdValue["value"],
> = Readonly<{
  employeeId: Person
  accountId: Account
  source: "primary" | "escalation"
  selectorsJson: string
  eligibleFrom: string | null
  resolvedAt: string
}>
