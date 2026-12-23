import type { Context } from "@open-base/core/lib/database/execution-context"
import { type ApplicationError, ForbiddenError, UnexpectedError } from "@open-base/core/lib/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { HasEmployeeManagementAuthority } from "@open-base/core/company/organization/interface/queries/has-employee-management-authority"
import { IsOrganizationUnitManager } from "@open-base/core/company/organization/interface/queries/is-organization-unit-manager"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"

type Props = Readonly<{
  session: CompanySessionValue
  requesterId: EmployeeId
  requesterCode: string
  /** 入社の申請では null。 */
  targetId: EmployeeId | null
  targetDepartmentCode: string | null
}>

/**
 * 申請者が、対象の従業員か入社先の組織の人事変更を申請できるかを確かめる。
 * 全員の人事を読める主体は範囲を問わない。
 */
export class AuthorizePersonnelActionRequestAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<true | ApplicationError> {
    if (props.session.hasPermission("employee:lifecycle:read:all")) {
      return true
    }

    const isInScope =
      props.targetId === null
        ? await new IsOrganizationUnitManager(this.c).execute({
            employeeCode: props.requesterCode,
            organizationUnitCode: props.targetDepartmentCode,
          })
        : await new HasEmployeeManagementAuthority(this.c).execute({
            actorEmployeeId: props.requesterId,
            targetEmployeeId: props.targetId,
          })

    if (isInScope instanceof Error) {
      return new UnexpectedError("組織スコープを解決できません", { cause: isInScope })
    }

    if (isInScope) {
      return true
    }

    return new ForbiddenError(
      props.targetId === null
        ? "対象組織への入社を申請できません"
        : "対象従業員の人事変更を申請できません",
      "forbidden",
    )
  }
}
