import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import { ReadSystemPrincipal } from "@open-base/core/system/identity/interface/queries/read-system-principal"

export class IncidentDirectoryAdapter {
  constructor(private readonly c: Context) {}
  async principalExists(principalId: string) {
    const principal = await new ReadSystemPrincipal(this.c).execute({ principalId })

    if (principal instanceof Error) {
      return principal
    }

    return principal !== null
  }
  async recipientOf(employeeId: string, today: string): Promise<string | null | Error> {
    const result = await this.recipients([employeeId], today)

    return result instanceof Error ? result : (result.get(employeeId) ?? null)
  }

  async recipients(employeeIds: string[], today: string): Promise<Map<string, string> | Error> {
    if (!employeeIds.length) {
      return new Map<string, string>()
    }

    const directory = new CompanyEmployeeDirectory(this.c)

    const employees = await directory.findForEmployeeIds(
      employeeIds.map((id) => WorkforceIdValue.restore("employee", id)),
      CalendarDateValue.restore(today),
    )

    if (employees instanceof Error) {
      return employees
    }

    const active = employees
      .filter((entry) => entry.employment?.status === "ACTIVE")
      .map((entry) => String(entry.id))

    if (!active.length) {
      return new Map<string, string>()
    }

    const accounts = new ReadCompanyAccountEmployeeLinks(this.c)

    const links = await accounts.findMany({
      employeeIds: active,
      asOf: CalendarDateValue.restore(today),
    })

    if (links instanceof Error) {
      return links
    }

    return new Map(links.map((link) => [String(link.employeeId), String(link.accountId)]))
  }
}
