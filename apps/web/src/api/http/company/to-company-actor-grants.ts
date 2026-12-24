import type { CompanyPermissionKey } from "@open-base/core/company/workforce/permissions"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

type CompanyActorGrants = Readonly<{
  capabilities: CompanyActorValue["capabilities"]
  permissions: ReadonlyArray<CompanyPermissionKey>
}>

/**
 * System permissionをCompanyの資格へ写像する。
 * 従業員の登録・更新権限から会社全体の変更資格（company:write）や
 * 人事発令の確定権限（employee:write）を導出しない。
 * 資格は対応する権限からだけ作る。管理者の権限（system:admin）は会社を初期化する資格だけになり、
 * ほかの資格の代わりにしない。
 */
export function toCompanyActorGrants(
  hasPermission: (permission: string) => boolean,
): CompanyActorGrants {
  const managesOrganization = hasPermission("org:manage")
  const capabilities: CompanyActorValue["capabilities"][number][] = []
  const permissions: CompanyPermissionKey[] = []

  if (hasPermission("employee:read") || managesOrganization) {
    capabilities.push("company:read")
  }
  if (managesOrganization) {
    capabilities.push("company:write")
  }
  // 組織の管理だけでは従業員を更新できないため、組織の管理も持つ人から従業員の編集の資格を落とさない。
  if (hasPermission("employee:update")) {
    capabilities.push("company:workforce:update")
  }
  if (hasPermission("system:admin")) {
    capabilities.push("company:admin")
  }

  if (managesOrganization) {
    permissions.push("org:read", "org:write", "master:org:write")
  } else if (hasPermission("employee:read")) {
    permissions.push("org:read")
  }
  if (hasPermission("employee:read")) {
    permissions.push("employee:read")
  }
  if (hasPermission("employee:attributes:read")) {
    permissions.push("employee:attributes:read")
  }
  // employee:writeは人事発令の確定（employee:lifecycle:apply）として扱われる。
  if (hasPermission("employee:lifecycle:apply")) {
    permissions.push("employee:write")
  }
  if (hasPermission("employee:update")) {
    permissions.push("employee:write:basic")
  }
  if (hasPermission("employee_event:manage")) {
    permissions.push("employee:write:attributes")
  }
  // アカウントと従業員の紐付けはアカウント管理の資格として扱い、組織管理からは導出しない。
  if (hasPermission("account:manage")) {
    permissions.push("account_link:write")
  }
  // 役員等の任期は登記する事項のため、組織管理や従業員の編集から導かず、専用の権限だけで開く。
  if (hasPermission("officer:manage")) {
    permissions.push("officer:write")
  }
  if (hasPermission("grade:manage")) {
    permissions.push("master:grade:write")
  }
  if (hasPermission("position:manage")) {
    permissions.push("master:position:write")
  }

  return { capabilities, permissions }
}
