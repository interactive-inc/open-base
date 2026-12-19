import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/definitions/company-personnel-session.definition"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/domain/definitions/lifecycle-types.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export type DirectPersonnelActionCommand = Readonly<{
  session: CompanyPersonnelSession
  employeeId: EmployeeId
  input: PersonnelActionInput
  idempotencyKey: string
  expectedCompanyRevision?: number
  expectedEmployeeRevision: number
  expectedOrganizationRevision: number | null
}>
