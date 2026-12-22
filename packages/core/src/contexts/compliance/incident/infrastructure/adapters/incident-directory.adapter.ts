import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { restoreWorkforceId } from "@open-base/core/company/kernel/lib/workforce-id"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { OpenPrincipalDirectory } from "@open-base/core/system/identity/interface/operations/open-principal-directory"

export class IncidentDirectoryAdapter {
  constructor(private readonly c: Context) {}
  async principalExists(principalId: string) {
    const directory = new OpenPrincipalDirectory(this.c)
    const principal = await directory.find({ principalId })

    if (principal instanceof Error) {
      return principal
    }

    return principal !== null
  }
  async recipientOf(employeeId: string, today: string): Promise<string | null | Error> {
    const directory = new OpenCompanyEmployeeDirectory(this.c)

    const employees = await directory.findForEmployeeIds(
      [restoreWorkforceId("employee", employeeId)],
      CalendarDateValue.restore(today),
    )

    if (employees instanceof Error) {
      return employees
    }

    if (
      !employees.some((entry) => entry.id === employeeId && entry.employment?.status === "ACTIVE")
    ) {
      return null
    }

    const accounts = new ReadCompanyAccountEmployeeLinks(this.c)

    const links = await accounts.findMany({
      employeeIds: [employeeId],
      asOf: CalendarDateValue.restore(today),
    })

    if (links instanceof Error) {
      return links
    }

    return links.find((link) => link.employeeId === employeeId)?.accountId ?? null
  }
}
