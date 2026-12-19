import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import type { EmployeeRelation } from "@open-base/core/company/organization/domain/definitions/employee-relation.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { resolveWorkforceEmployeeRelation } from "@open-base/core/company/organization/domain/policies/resolve-workforce-employee-relation.policy"
import { ReadCanonicalOrganizationStateAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/read-canonical-organization-state.adapter"

type Context = CompanyContext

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
    if (snapshot instanceof Error) return snapshot

    return resolveWorkforceEmployeeRelation({
      states: snapshot.employees,
      managementRelations: snapshot.managementRelations,
      viewerEmployeeId: props.viewerEmployeeId,
      targetEmployeeId: props.targetEmployeeId,
    })
  }
}
