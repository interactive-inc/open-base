import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"

export class EmployeeDirectory {
  constructor(private readonly c: Context) {}

  private async entries(ids: readonly string[], on?: CalendarDate) {
    const directory = new CompanyEmployeeDirectory(this.c)

    const entries = await directory.findForEmployeeIds(
      ids.map((id) => WorkforceIdValue.restore("employee", id)),
      on,
    )

    if (entries instanceof Error) {
      throw new UnavailableError(
        "employee_directory_unavailable",
        "employee_directory_unavailable",
        { cause: entries },
      )
    }

    return entries
  }

  async primaryAssignmentOn(employeeId: string, today: CalendarDate) {
    const entries = await this.entries([employeeId], today)
    const entry = entries.find((item) => item.id === employeeId)

    return { employeeId, organizationUnitId: entry?.primaryAssignment?.organizationUnitId ?? null }
  }

  readonly active = async (ids: readonly string[]) => {
    const entries = await this.entries(ids)
    return (
      entries.length === ids.length &&
      entries.every((entry) => entry.employment?.status === "ACTIVE")
    )
  }

  readonly exists = async (id: string, on?: CalendarDate) =>
    (await this.entries([id], on)).length === 1

  readonly allExistOn = async (ids: readonly string[], on: CalendarDate) => {
    const found = new Set<string>((await this.entries(ids, on)).map((entry) => entry.id))
    return ids.every((id) => found.has(id))
  }

  readonly allActiveOn = async (ids: readonly string[], on: CalendarDate) => {
    const active = await this.activeOn(ids, on)
    return ids.every((id) => active.has(id))
  }

  readonly activeOn = async (ids: readonly string[], on: CalendarDate) => {
    const entries = await this.entries(ids, on)
    return new Set<string>(
      entries.flatMap((entry) => (entry.employment?.status === "ACTIVE" ? [entry.id] : [])),
    )
  }
}
