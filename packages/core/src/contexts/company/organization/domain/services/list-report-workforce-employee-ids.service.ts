import type { OrganizationalAuthorityProjection } from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { managementAuthority } from "@open-base/core/company/organization/lib/management-authority"
import type { WorkforceStateProps } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ListReportWorkforceEmployeeIdsService {
  /** 管理ラインだけを対象に、actorの配下Employee IDを返す。 */
  list(props: {
    states: ReadonlyArray<WorkforceStateProps>
    managementRelations: OrganizationalAuthorityProjection["managementRelations"]
    actorEmployeeId: EmployeeId
  }): ReadonlyArray<EmployeeId> {
    return props.states
      .map((state) => state.employeeId)
      .filter((employeeId) => employeeId !== props.actorEmployeeId)
      .filter(
        (employeeId) =>
          managementAuthority.resolveEmployeeManagementAuthority({
            states: props.states,
            managementRelations: props.managementRelations,
            actorEmployeeId: props.actorEmployeeId,
            targetEmployeeId: employeeId,
          }).managementChain,
      )
      .toSorted()
  }
}
