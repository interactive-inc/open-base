import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeRelation } from "@open-base/core/company/organization/domain/values/employee-relation.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { ResolveWorkforceEmployeeRelationService } from "@open-base/core/company/organization/domain/services/resolve-workforce-employee-relation.service"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"

/** canonical Company snapshotから、閲覧者と対象者の組織上の関係を解決する。 */
export class ResolveEmployeeRelationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolveEmployeeRelation(props: {
    viewerEmployeeId: EmployeeId
    targetEmployeeId: EmployeeId
  }): Promise<EmployeeRelation | Error> {
    const snapshot = await new ReadCanonicalOrganizationStateAdapter(
      this.c,
    ).readCanonicalOrganizationState()

    if (snapshot instanceof Error) {
      return snapshot
    }

    return new ResolveWorkforceEmployeeRelationService().resolve({
      states: snapshot.employees,
      managementRelations: snapshot.managementRelations,
      viewerEmployeeId: props.viewerEmployeeId,
      targetEmployeeId: props.targetEmployeeId,
    })
  }
}
