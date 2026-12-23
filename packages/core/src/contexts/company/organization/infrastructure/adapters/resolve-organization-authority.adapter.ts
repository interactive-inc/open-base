import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { EmployeeManagementAuthorityValue } from "@open-base/core/company/organization/domain/values/employee-management-authority.value"
import { ReadCanonicalOrganizationState } from "@open-base/core/company/organization/interface/queries/read-canonical-organization-state"
import type { Context } from "@open-base/core/lib/database/execution-context"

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
  ): Promise<EmployeeManagementAuthorityValue | Error> {
    const snapshot = await new ReadCanonicalOrganizationState(this.c).execute()

    if (snapshot instanceof Error) {
      return snapshot
    }

    return EmployeeManagementAuthorityValue.resolve({
      states: snapshot.employees,
      managementRelations: snapshot.managementRelations,
      actorEmployeeId,
      targetEmployeeId,
    })
  }
}
