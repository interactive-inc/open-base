import { NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import type { Context } from "@open-base/core/lib/database/execution-context"

export class WhistleblowingEmployeeAdapter {
  constructor(private readonly c: Context) {}
  /** 従業員が今日在籍し、アカウントと結び付いていることを確かめる。 */
  async requireEmployee(employeeId: string, today: string) {
    const directory = new CompanyEmployeeDirectory(this.c)

    const entries = await directory.findForEmployeeIds(
      [WorkforceIdValue.restoreOpaque("employee", employeeId)],
      CalendarDateValue.restore(today),
    )

    if (entries instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: entries })
    }

    if (
      !entries.some((entry) => entry.id === employeeId && entry.employment?.status === "ACTIVE")
    ) {
      return new NotFoundError("employee_not_found")
    }

    const accounts = new ReadCompanyAccountEmployeeLinks(this.c)

    const links = await accounts.findMany({
      employeeIds: [employeeId],
      asOf: CalendarDateValue.restore(today),
    })

    if (links instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: links })
    }

    const accountId = links.find((link) => link.employeeId === employeeId)?.accountId

    if (!accountId) {
      return new NotFoundError("employee_not_found")
    }

    return null
  }
}
