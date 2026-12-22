import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type DirectPersonnelActionCommand = Readonly<{
  session: CompanyPersonnelSession
  employeeId: EmployeeId
  input: PersonnelActionInput
  idempotencyKey: string
  expectedCompanyRevision?: number
  expectedEmployeeRevision: number
  expectedOrganizationRevision: number | null
}>
