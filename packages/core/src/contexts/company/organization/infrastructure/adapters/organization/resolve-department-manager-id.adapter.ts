import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ResolveDepartmentManagerIdAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** canonical AssignmentとMANAGER Responsibilityから指定時点の一意な部門長を解決する。 */
  async resolveDepartmentManagerId(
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
    const organizationUnitId = target?.primaryAssignment?.organizationUnitId

    if (organizationUnitId === undefined) {
      return null
    }

    const managers = snapshot.employees.flatMap((employee) =>
      employee.responsibilities.some(
        (responsibility) =>
          responsibility.responsibilityType === "MANAGER" &&
          responsibility.organizationUnitId === organizationUnitId,
      )
        ? [employee.employeeId]
        : [],
    )

    if (managers.length > 1) {
      return new Error("organization manager is ambiguous")
    }

    return managers[0] ?? null
  }
}
