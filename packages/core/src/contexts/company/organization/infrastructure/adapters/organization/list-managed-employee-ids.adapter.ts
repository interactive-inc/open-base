import type { Context } from "@open-base/core/lib/database/execution-context"
import { ListManagedWorkforceEmployeeIdsService } from "@open-base/core/company/organization/domain/services/list-managed-workforce-employee-ids.service"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ListManagedEmployeeIdsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** actor が管理できる社員IDを返す。受信箱の絞り込みに使う。 */
  async listManagedEmployeeIds(
    actorEmployeeId: EmployeeId,
    asOf?: CalendarDate,
  ): Promise<ReadonlyArray<EmployeeId> | Error> {
    const snapshot = await new ReadCanonicalOrganizationStateAdapter(
      this.c,
    ).readCanonicalOrganizationState(asOf)

    if (snapshot instanceof Error) {
      return snapshot
    }

    const employeeIds = new ListManagedWorkforceEmployeeIdsService().list({
      states: snapshot.employees,
      managementRelations: snapshot.managementRelations,
      actorEmployeeId,
    })

    return employeeIds.toSorted((left, right) => left.localeCompare(right))
  }
}
