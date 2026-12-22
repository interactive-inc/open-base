import type { OrganizationalAuthorityProjection } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import { managementChain } from "@open-base/core/company/organization/lib/management-chain"
import type { WorkforceStateProps } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ResolveWorkforceEmployeeRelationService {
  /** 検証済みsnapshotから、閲覧者と対象者のApp向け関係を解決する。 */
  resolve(props: {
    states: ReadonlyArray<WorkforceStateProps>
    managementRelations: OrganizationalAuthorityProjection["managementRelations"]
    viewerEmployeeId: EmployeeId
    targetEmployeeId: EmployeeId
  }): Readonly<{ isSelf: boolean; isReport: boolean; isSameDepartment: boolean }> {
    if (props.viewerEmployeeId === props.targetEmployeeId) {
      return { isSelf: true, isReport: false, isSameDepartment: false }
    }

    const states = new Map(props.states.map((state) => [state.employeeId, state]))
    const viewer = states.get(props.viewerEmployeeId)
    const target = states.get(props.targetEmployeeId)

    if (!WorkforceStateValue.isEligible(viewer) || !WorkforceStateValue.isEligible(target)) {
      return { isSelf: false, isReport: false, isSameDepartment: false }
    }

    const viewerOrganizationUnitIds = new Set(
      WorkforceStateValue.assignments(viewer).map((assignment) => assignment.organizationUnitId),
    )

    const isSameDepartment = WorkforceStateValue.assignments(target).some((assignment) =>
      viewerOrganizationUnitIds.has(assignment.organizationUnitId),
    )

    return {
      isSelf: false,
      isReport: managementChain.isInWorkforceManagementChain({
        states,
        managementRelations: props.managementRelations,
        actorEmployeeId: props.viewerEmployeeId,
        targetEmployeeId: props.targetEmployeeId,
      }),
      isSameDepartment,
    }
  }
}
