import type { WorkflowApproverSelector } from "@open-base/core/company/organization/domain/definitions/company-procedure-workflow.definition"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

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
