import type { Context } from "@open-base/core/lib/database/execution-context"
import { CurrentOrganizationReadModelAdapter } from "@open-base/core/company/organization/infrastructure/adapters/current-organization-read-model.adapter"

type Props = Readonly<{
  employeeCode: string
  organizationUnitCode: string | null
}>

/** 従業員が、現在の組織でその単位のただ一人の管理者かを返す。 */
export class IsOrganizationUnitManager {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean | Error> {
    const organization = await new CurrentOrganizationReadModelAdapter(
      this.c,
    ).loadCurrentOrganization()

    if (organization instanceof Error) {
      return organization
    }

    return (
      props.organizationUnitCode !== null &&
      organization.managerByDepartmentCode.get(props.organizationUnitCode) === props.employeeCode
    )
  }
}
