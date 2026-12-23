import { InvalidCompanyActorError } from "@open-base/core/company/workforce/domain/errors"
import {
  type CompanyPermissionKey,
  COMPANY_PERMISSION_KEYS,
} from "@open-base/core/company/workforce/lib/company-permission-key"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type CompanyCapability = (typeof CompanyActorValue.companyCapabilities)[number]

type CompanyActorProps = Readonly<{
  accountId: string
  employeeId: string | null
  organizationIds: ReadonlyArray<string>
  capabilities: ReadonlyArray<CompanyCapability>
  permissions?: ReadonlyArray<CompanyPermissionKey>
}>
type Props = CompanyActorProps

/** 認証結果からCompanyへ渡す、検証済みかつ変更不能な実行主体。 */
export class CompanyActorValue {
  static readonly companyCapabilities = [
    "company:read",
    "company:write",
    "company:workforce:update",
    "company:master:write",
    "company:admin",
  ] as const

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
      props.employeeId === null ? null : restoreOpaqueWorkforceId("employee", props.employeeId)

    this.organizationIds = Object.freeze([...props.organizationIds])
    this.capabilities = Object.freeze([...props.capabilities])
    this.permissions = Object.freeze([...(props.permissions ?? [])])
    Object.freeze(this)
  }

  static restore(props: CompanyActorProps): CompanyActorValue {
    let employeeIdIsValid = true

    if (props.employeeId !== null) {
      try {
        restoreOpaqueWorkforceId("employee", props.employeeId)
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
      props.capabilities.some(
        (capability) => !CompanyActorValue.companyCapabilities.includes(capability),
      ) ||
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

  hasCapability(capability: CompanyCapability): boolean {
    return this.capabilities.includes("company:admin") || this.capabilities.includes(capability)
  }

  canUpdateWorkforce(): boolean {
    return this.hasCapability("company:write") || this.hasCapability("company:workforce:update")
  }

  hasPermission(permission: CompanyPermissionKey): boolean {
    return this.hasCapability("company:admin") || this.permissions.includes(permission)
  }

  /** 資源の公開属性と履歴・変更理由を読む、会社共通の閲覧資格。 */
  canReadResource(type: CompanyResourceType): boolean {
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
      type === "personnel-action"
    ) {
      return this.hasPermission("employee:read")
    }

    return true
  }
}
