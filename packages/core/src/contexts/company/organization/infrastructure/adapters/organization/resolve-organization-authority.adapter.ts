import { type EmployeeManagementAuthority as OrganizationAuthority } from "@open-base/core/company/organization/domain/definitions/employee-management-authority.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { resolveEmployeeManagementAuthority } from "@open-base/core/company/organization/domain/policies/resolve-employee-management-authority.policy"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"

/**
 * 組織図上で actor が target に対して持つ管理関係を解決する。
 * IAM permission は「操作能力」、本関数は「対象範囲」だけを扱う。
 */
async function resolveOrganizationAuthority(
  c: CompanyContext,
  actorEmployeeId: EmployeeId,
  targetEmployeeId: EmployeeId,
): Promise<OrganizationAuthority | Error> {
  const snapshot = await new ReadCanonicalOrganizationStateAdapter(
    c,
  ).readCanonicalOrganizationState()
  if (snapshot instanceof Error) return snapshot

  return resolveEmployeeManagementAuthority({
    states: snapshot.employees,
    managementRelations: snapshot.managementRelations,
    actorEmployeeId,
    targetEmployeeId,
  })
}
type Context = CompanyContext

export class ResolveOrganizationAuthorityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolveOrganizationAuthority(
    actorEmployeeId: EmployeeId,
    targetEmployeeId: EmployeeId,
  ): Promise<OrganizationAuthority | Error> {
    return resolveOrganizationAuthority(this.c, actorEmployeeId, targetEmployeeId)
  }
}
