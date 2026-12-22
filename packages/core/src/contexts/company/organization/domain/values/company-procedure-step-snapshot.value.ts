import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type WorkflowStepCandidateSnapshot = Readonly<{
  employeeId: EmployeeId
  accountId: AccountId
  source: "primary" | "escalation"
  selectorsJson: string
  eligibleFrom: string | null
  resolvedAt: string
}>

export type WorkflowStepSnapshotDraft = Readonly<{
  requiredApprovals: number
  activatedAt: string
  dueAt: string | null
  escalatedAt: string | null
  resolutionReason: "activation" | "initialization" | "manual_repair"
  resolutionId: string
  candidates: ReadonlyArray<WorkflowStepCandidateSnapshot>
}>
