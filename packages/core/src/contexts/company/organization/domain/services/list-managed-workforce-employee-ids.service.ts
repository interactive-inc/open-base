import type { OrganizationalAuthorityProjection } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { managementAuthority } from "@open-base/core/company/organization/lib/management-authority"
import type { WorkforceStateProps } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ListManagedWorkforceEmployeeIdsService {
  /** 検証済みCompany snapshotだけから、actorが管理できるEmployee IDを決定的に返す。 */
  list(props: {
    states: ReadonlyArray<WorkforceStateProps>
    managementRelations: OrganizationalAuthorityProjection["managementRelations"]
    actorEmployeeId: EmployeeId
  }): ReadonlyArray<EmployeeId> {
    return props.states
      .map((state) => state.employeeId)
      .filter((employeeId) => employeeId !== props.actorEmployeeId)
      .filter((employeeId) => {
        const authority = managementAuthority.resolveEmployeeManagementAuthority({
          states: props.states,
          managementRelations: props.managementRelations,
          actorEmployeeId: props.actorEmployeeId,
          targetEmployeeId: employeeId,
        })

        return authority.managementChain || authority.departmentManager
      })
      .toSorted()
  }
}
