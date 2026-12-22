import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplyDirectPersonnelAction } from "@open-base/core/company/personnel/application/employee-lifecycle/apply-direct-personnel-action"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-persistence.adapter"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action.adapter"

/** 直接発令の認可を、発令と同じ D1 バッチの先頭で再検証する。 */
export function createDirectPersonnelAction(
  c: Context,
  authorizationAssertions: ReadonlyArray<D1PreparedStatement>,
): ApplyDirectPersonnelAction {
  const persistence = new PersonnelActionPersistenceAdapter(c)
  return new ApplyDirectPersonnelAction(c, {
    organization: new ReadOrganizationUnits(c),
    workforce: new ReadOrganizationWorkforceSnapshot(c),
    lifecycle: new ReadEmployeeLifecycle(c),
    actions: new PersonnelActionAdapter(c),
    write: (props) => persistence.write(props, authorizationAssertions),
  })
}
