import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { CompanyAccountParticipant } from "@/api/http/accounts/company-account-participant"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** Accountに対応する会社上の主体を、Companyと同じ期間snapshotで解決する。 */
export async function resolveCompanyAccountParticipants(
  c: Context,
  accountIds: ReadonlyArray<AccountIdValue["value"]>,
): Promise<ReadonlyArray<CompanyAccountParticipant> | Error> {
  const entries = await new CompanyEmployeeDirectory(c).findForAccountIds(accountIds)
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
