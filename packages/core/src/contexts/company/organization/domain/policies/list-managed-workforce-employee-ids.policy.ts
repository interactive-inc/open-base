import type { OrganizationalAuthorityProjection } from "@open-base/core/company/organization/domain/definitions/organizational-authority.definition"
import { resolveEmployeeManagementAuthority } from "@open-base/core/company/organization/domain/policies/resolve-employee-management-authority.policy"
import type { WorkforceStateAt } from "@open-base/core/company/workforce/domain/policies/resolve-workforce-state.policy"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

/** 検証済みCompany snapshotだけから、actorが管理できるEmployee IDを決定的に返す。 */
export function listManagedWorkforceEmployeeIds(props: {
  states: ReadonlyArray<WorkforceStateAt>
  managementRelations: OrganizationalAuthorityProjection["managementRelations"]
  actorEmployeeId: EmployeeId
}): ReadonlyArray<EmployeeId> {
  return props.states
    .map((state) => state.employeeId)
    .filter((employeeId) => employeeId !== props.actorEmployeeId)
    .filter((employeeId) => {
      const authority = resolveEmployeeManagementAuthority({
        states: props.states,
        managementRelations: props.managementRelations,
        actorEmployeeId: props.actorEmployeeId,
        targetEmployeeId: employeeId,
      })
      return authority.managementChain || authority.departmentManager
    })
    .toSorted()
}
