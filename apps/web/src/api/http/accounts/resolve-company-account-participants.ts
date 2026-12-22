import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { EmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"

export type CompanyAccountParticipant = Readonly<{
  accountId: AccountId
  employeeId: EmployeeId
  employeeCode: string | null
  employeeName: string
  departmentName: string | null
  status: EmploymentStatus | null
}>

/** Accountに対応する会社上の主体を、Companyと同じ期間snapshotで解決する。 */
export async function resolveCompanyAccountParticipants(
  c: Context,
  accountIds: ReadonlyArray<AccountId>,
): Promise<ReadonlyArray<CompanyAccountParticipant> | Error> {
  const entries = await new OpenCompanyEmployeeDirectory(c).findForAccountIds(accountIds)
  if (entries instanceof Error) {
    return entries
  }

  return entries.map((entry) => ({
    accountId: entry.accountId,
    employeeId: entry.employee.id,
    employeeCode: entry.employee.employeeCode,
    employeeName: entry.employee.officialName,
    departmentName: entry.employee.primaryAssignment?.organizationUnitName ?? null,
    status: entry.employee.employment?.status ?? null,
  }))
}
