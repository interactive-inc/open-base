import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplyDirectPersonnelAction } from "@open-base/core/company/personnel/application/apply-direct-personnel-action"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { ValidatePersonnelOrganizationChangeAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/validate-personnel-organization-change.adapter"

/** 直接発令の保存と確認を組み立てる。 */
export function createDirectPersonnelAction(c: Context): ApplyDirectPersonnelAction {
  return new ApplyDirectPersonnelAction(c, {
    lifecycle: new ReadEmployeeLifecycle(c),
    actions: new PersonnelActionAdapter(c),
    organizationChange: new ValidatePersonnelOrganizationChangeAdapter(c),
    persistence: new PersonnelActionPersistenceAdapter(c),
  })
}
