import type { Context } from "@open-base/core/lib/database/execution-context"
import { type EmployeeManagementAuthority as OrganizationAuthority } from "@open-base/core/company/organization/lib/employee-management-authority"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { managementAuthority } from "@open-base/core/company/organization/lib/management-authority"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"

export class ResolveOrganizationAuthorityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 組織図上で actor が target に対して持つ管理関係を解決する。
   * IAM permission は「操作能力」、本関数は「対象範囲」だけを扱う。
   */
  async resolveOrganizationAuthority(
    actorEmployeeId: EmployeeId,
    targetEmployeeId: EmployeeId,
  ): Promise<OrganizationAuthority | Error> {
    const snapshot = await new ReadCanonicalOrganizationStateAdapter(
      this.c,
    ).readCanonicalOrganizationState()

    if (snapshot instanceof Error) {
      return snapshot
    }

    return managementAuthority.resolveEmployeeManagementAuthority({
      states: snapshot.employees,
      managementRelations: snapshot.managementRelations,
      actorEmployeeId,
      targetEmployeeId,
    })
  }
}
