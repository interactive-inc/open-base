import type { EmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

type Props = Readonly<{
  accountId: AccountId
  employeeId: EmployeeId
  employmentStatus: EmploymentStatus
  permissions: ReadonlySet<string>
  roleKeys: ReadonlyArray<string>
}>

/** 認証済みSystem AccountとCompany上の在籍・権限を結び付けた実行主体。 */
export class CompanySessionValue {
  readonly accountId
  readonly employeeId
  readonly employmentStatus
  readonly permissions
  readonly roleKeys
  constructor(props: Props) {
    this.accountId = props.accountId
    this.employeeId = props.employeeId
    this.employmentStatus = props.employmentStatus
    this.permissions = props.permissions
    this.roleKeys = props.roleKeys
    Object.freeze(this)
  }

  hasPermission(permission: string): boolean {
    return permission.length > 0 && this.permissions.has(permission)
  }
}
