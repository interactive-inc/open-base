import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"

/** Companyが所有するEmployeeと、現在の雇用・主務所属を合成した読取りモデル。 */
export type CompanyEmployeeDirectoryEntry = Readonly<{
  id: EmployeeId
  officialName: string
  employeeCode: string | null
  email: string | null
  phone: string | null
  employment: Readonly<{
    id: EmploymentId
    status: EmploymentStatus
  }> | null
  primaryAssignment: Readonly<{
    organizationUnitId: string
    organizationUnitCode: string
    organizationUnitName: string
    positionTitle: string | null
  }> | null
}>
