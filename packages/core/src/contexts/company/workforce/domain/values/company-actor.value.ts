import { InvalidCompanyActorError } from "@open-base/core/company/workforce/domain/errors"
import {
  type CompanyPermissionKey,
  COMPANY_PERMISSION_KEYS,
} from "@open-base/core/company/workforce/permissions"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

const companyCapabilities = [
  "company:read",
  "company:write",
  "company:workforce:update",
  "company:master:write",
  "company:admin",
] as const

type CompanyCapability = (typeof companyCapabilities)[number]

type Props = Readonly<{
  accountId: string
  employeeId: string | null
  organizationIds: ReadonlyArray<string>
  capabilities: ReadonlyArray<CompanyCapability>
  permissions?: ReadonlyArray<CompanyPermissionKey>
}>

/** 認証結果からCompanyへ渡す、検証済みかつ変更不能な実行主体。 */
export class CompanyActorValue {
  readonly accountId: string
  readonly employeeId: EmployeeId | null
  readonly organizationIds: ReadonlyArray<string>
  readonly capabilities: ReadonlyArray<CompanyCapability>
  readonly permissions: ReadonlyArray<CompanyPermissionKey>

  private static isOpaqueIdentifier(value: string): boolean {
    return value.length >= 1 && value.length <= 256 && value.trim() === value
  }

  private constructor(props: Props) {
    this.accountId = props.accountId

    this.employeeId =
      props.employeeId === null ? null : WorkforceIdValue.restore("employee", props.employeeId)

    this.organizationIds = Object.freeze([...props.organizationIds])
    this.capabilities = Object.freeze([...props.capabilities])
    this.permissions = Object.freeze([...(props.permissions ?? [])])
    Object.freeze(this)
  }

  static restore(props: Props): CompanyActorValue {
    let employeeIdIsValid = true

    if (props.employeeId !== null) {
      try {
        WorkforceIdValue.restore("employee", props.employeeId)
      } catch {
        employeeIdIsValid = false
      }
    }

    if (
      !CompanyActorValue.isOpaqueIdentifier(props.accountId) ||
      !employeeIdIsValid ||
      props.organizationIds.length === 0 ||
      props.organizationIds.some(
        (organizationId) =>
          organizationId !== "*" && !CompanyActorValue.isOpaqueIdentifier(organizationId),
      ) ||
      new Set(props.organizationIds).size !== props.organizationIds.length ||
      props.capabilities.some((capability) => !companyCapabilities.includes(capability)) ||
      new Set(props.capabilities).size !== props.capabilities.length ||
      (props.permissions ?? []).some(
        (permission) => !COMPANY_PERMISSION_KEYS.includes(permission),
      ) ||
      new Set(props.permissions ?? []).size !== (props.permissions ?? []).length
    ) {
      throw new InvalidCompanyActorError()
    }

    return new CompanyActorValue(props)
  }

  canAccessOrganization(organizationId: string): boolean {
    return this.organizationIds.includes(organizationId) || this.organizationIds.includes("*")
  }

  /** 資格は一つずつ確かめる。会社を初期化する資格（company:admin）も、ほかの資格の代わりにしない。 */
  hasCapability(capability: CompanyCapability): boolean {
    return this.capabilities.includes(capability)
  }

  /**
   * 人、従業員、雇用を変えられるか。登録と取消には、会社の変更の資格と人事発令の確定の権限の両方が要る。
   * 組織の管理だけを任された人に、従業員を増やしたり消したりさせないため。更新は従業員の編集の資格だけでもできる。
   */
  canChangeWorkforce(action: "create" | "update" | "delete"): boolean {
    if (action === "update" && this.hasCapability("company:workforce:update")) {
      return true
    }

    return this.hasCapability("company:write") && this.hasPermission("employee:write")
  }

  /** 会社の集まり（部署とチーム）を見て、チームを作れるか。 */
  canUseUnits(): boolean {
    return (
      this.canAccessOrganization(CompanyOrganizationIdValue.DEFAULT) &&
      this.hasCapability("company:read")
    )
  }

  /** 組織を管理する人として、持ち主でないチームも扱い、部署を非公開にできるか。 */
  managesUnits(): boolean {
    return this.canUseUnits() && this.hasPermission("org:write")
  }

  hasPermission(permission: CompanyPermissionKey): boolean {
    return this.permissions.includes(permission)
  }

  /** 資源の公開属性と履歴・変更理由を読む、会社共通の閲覧資格。 */
  canReadResource(type: ResourceRevisionValue["type"]): boolean {
    if (!this.hasCapability("company:read")) {
      return false
    }

    if (type === "grade-assignment") {
      return this.hasPermission("employee:attributes:read")
    }

    if (
      type === "person" ||
      type === "employee" ||
      type === "employment" ||
      type === "account-employee-link" ||
      type === "person-external-account" ||
      type === "personnel-action"
    ) {
      return this.hasPermission("employee:read")
    }

    return true
  }
}
