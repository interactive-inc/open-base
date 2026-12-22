import { InvalidCompanyActorError } from "@open-base/core/company/workforce/domain/errors"
import {
  type CompanyPermissionKey,
  COMPANY_PERMISSION_KEYS,
} from "@open-base/core/company/workforce/lib/iam/company-permission-key"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export type CompanyCapability = (typeof CompanyActorValue.companyCapabilities)[number]

export type CompanyActorProps = Readonly<{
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
}
