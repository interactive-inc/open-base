import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ResolveDirectManagerIdAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** canonical Assignmentから指定時点の一意な直属上長を解決する。 */
  async resolveDirectManagerId(
    targetEmployeeId: EmployeeId,
    asOf: string,
  ): Promise<EmployeeId | null | Error> {
    const snapshot = await new ReadCanonicalOrganizationStateAdapter(
      this.c,
    ).readCanonicalOrganizationState(CalendarDateValue.restore(asOf))

    if (snapshot instanceof Error) {
      return snapshot
    }

    const target = snapshot.employees.find((employee) => employee.employeeId === targetEmployeeId)
    const managerEmployeeId = target?.primaryAssignment?.managerEmployeeId ?? null

    return managerEmployeeId
  }
}
