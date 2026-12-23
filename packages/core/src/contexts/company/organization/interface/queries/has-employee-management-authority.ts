import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ResolveOrganizationAuthorityAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-organization-authority.adapter"

type Props = Readonly<{
  actorEmployeeId: EmployeeId
  targetEmployeeId: EmployeeId
}>

/** 従業員が、対象の従業員の指揮命令の上位か所属先の管理者かを返す。 */
export class HasEmployeeManagementAuthority {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean | Error> {
    const authority = await new ResolveOrganizationAuthorityAdapter(
      this.c,
    ).resolveOrganizationAuthority(props.actorEmployeeId, props.targetEmployeeId)

    if (authority instanceof Error) {
      return authority
    }

    return authority.managementChain || authority.departmentManager
  }
}
