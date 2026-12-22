import type { WorkflowApproverSelector } from "@open-base/core/company/organization/lib/company-procedure-workflow"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type WorkflowAccount = Readonly<{
  employeeId: EmployeeId
  accountId: AccountId
}>

export type WorkflowApproverProvenance = Readonly<{
  selector_index: number
  selector: WorkflowApproverSelector
  evidence: Readonly<Record<string, unknown>>
}>

export type WorkflowApproverMatch = Readonly<{
  employeeId: EmployeeId
  accountId: AccountId
  provenance: WorkflowApproverProvenance
}>
