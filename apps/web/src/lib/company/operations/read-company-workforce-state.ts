import { EmployeeLifecycleWorkforceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/employee-lifecycle-workforce.adapter"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadWorkforceState } from "@open-base/core/company/organization/lib/workforce/read-workforce-state"

/** 従業員の在籍と所属を、指定日の会社の正本から読む公開境界。 */
export function readCompanyWorkforceState(
  c: ConstructorParameters<typeof EmployeeLifecycleWorkforceAdapter>[0],
  ...input: Parameters<ReadWorkforceState["execute"]>
): ReturnType<ReadWorkforceState["execute"]> {
  return new ReadWorkforceState({
    workforce: new EmployeeLifecycleWorkforceAdapter(c),
    organization: new ReadOrganizationUnits(c),
  }).execute(...input)
}
