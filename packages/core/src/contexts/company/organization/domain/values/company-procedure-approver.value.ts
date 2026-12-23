import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"

/** 承認者の条件に当てはまった人と、その根拠。 */
export type WorkflowApproverMatch = Readonly<{
  employeeId: EmployeeId
  accountId: AccountIdValue["value"]
  provenance: Readonly<{
    selector_index: number
    selector: CompanyProcedureStep["approvers"][number]
    evidence: Readonly<Record<string, unknown>>
  }>
}>
