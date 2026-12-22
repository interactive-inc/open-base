import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreWorkforceId } from "@open-base/core/company/kernel/lib/workforce-id"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { Context } from "@open-base/core/lib/database/execution-context"

export class WhistleblowingEmployeeAdapter {
  constructor(private readonly c: Context) {}
  async requireEmployee(employeeId: string, today: string) {
    const directory = new OpenCompanyEmployeeDirectory(this.c)
    const entries = await directory.findForEmployeeIds(
      [restoreWorkforceId("employee", employeeId)],
      CalendarDateValue.restore(today),
    )
    if (entries instanceof Error) return "employee_directory_unavailable" as const
    if (!entries.some((entry) => entry.id === employeeId && entry.employment?.status === "ACTIVE"))
      return "employee_not_found" as const
    const accounts = new ReadCompanyAccountEmployeeLinks(this.c)
    const links = await accounts.findMany({
      employeeIds: [employeeId],
      asOf: CalendarDateValue.restore(today),
    })
    if (links instanceof Error) return "employee_directory_unavailable" as const
    const accountId = links.find((link) => link.employeeId === employeeId)?.accountId
    if (!accountId) return "employee_not_found" as const
    const authority = new CompanyAuthoritySnapshotGuard(this.c)
    const guard = await authority.execute({
      accountIds: [zAccountId.parse(String(accountId))],
      employeeCodes: [],
    })
    if (guard instanceof Error) return "employee_directory_unavailable" as const
    return [guard]
  }
}
