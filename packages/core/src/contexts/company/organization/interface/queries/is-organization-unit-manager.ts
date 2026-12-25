import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCurrentOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-current-organization-units"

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
    const units = await new ReadCurrentOrganizationUnits(this.c).execute()

    return units instanceof Error
      ? units
      : units.some(
          (unit) =>
            unit.code === props.organizationUnitCode &&
            unit.managerEmployeeCode === props.employeeCode,
        )
  }
}
