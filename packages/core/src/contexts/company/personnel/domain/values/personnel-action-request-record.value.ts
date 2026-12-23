import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

export type PersonnelActionRequestRecord = Readonly<{
  id: string
  applicationId: number
  systemProposalSeriesId: string
  systemCaseId: string
  proposalDigest: string
  targetEmployeeId: EmployeeId | null
  targetEmployeeCode: string
  targetEmployeeName: string
  targetDepartmentCode: string | null
  kind: string
  action: PersonnelActionInputValue["action"]
  payloadFingerprint: string
  requestedByEmployeeId: EmployeeId
  requestedByEmployeeCode: string
  requestedByEmployeeName: string
  baseEmployeeRevision: number
  baseOrganizationRevision: number | null
  baseCompanyRevision: number | null
  status: "pending" | "approved" | "rejected" | "withdrawn"
  currentStep: string | null
  createdAt: number
  appliedActionId: string | null
  withdrawnAt: number | null
}>
