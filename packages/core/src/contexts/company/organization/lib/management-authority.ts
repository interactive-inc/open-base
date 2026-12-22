import {
  type OrganizationalAuthorityProjection,
  type OrganizationalAuthorityManagementEdgeEvidence,
} from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import {
  type EmployeeManagementAuthority,
  noEmployeeManagementAuthority,
} from "@open-base/core/company/organization/lib/employee-management-authority"
import {
  type WorkforceStateProps,
  WorkforceStateValue,
} from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import { managementChain } from "@open-base/core/company/organization/lib/management-chain"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { authorityEvidence } from "@open-base/core/company/organization/lib/authority-evidence"

/** 検証済みCompany snapshotだけから、actorの対象Employeeに対する管理範囲を解決する。 */
function resolveEmployeeManagementAuthority(props: {
  states: ReadonlyArray<WorkforceStateProps>
  managementRelations: OrganizationalAuthorityProjection["managementRelations"]
  actorEmployeeId: EmployeeId
  targetEmployeeId: EmployeeId
}): EmployeeManagementAuthority {
  if (props.actorEmployeeId === props.targetEmployeeId) {
    return noEmployeeManagementAuthority
  }

  const states = new Map(props.states.map((state) => [state.employeeId, state]))
  const actor = states.get(props.actorEmployeeId)
  const target = states.get(props.targetEmployeeId)
  if (!WorkforceStateValue.isEligible(actor) || !WorkforceStateValue.isEligible(target)) {
    return noEmployeeManagementAuthority
  }

  const targetAssignments = WorkforceStateValue.assignments(target)
  const directManager = props.managementRelations.some(
    (relation) =>
      relation.employeeId === props.targetEmployeeId &&
      relation.managerEmployeeId === props.actorEmployeeId,
  )
  const targetOrganizationUnitIds = new Set(
    targetAssignments.map((assignment) => assignment.organizationUnitId),
  )
  const departmentManager = actor.responsibilities.some(
    (responsibility) =>
      responsibility.responsibilityType === "MANAGER" &&
      targetOrganizationUnitIds.has(responsibility.organizationUnitId),
  )

  return {
    directManager,
    departmentManager,
    managementChain: managementChain.isInWorkforceManagementChain({
      states,
      managementRelations: props.managementRelations,
      actorEmployeeId: props.actorEmployeeId,
      targetEmployeeId: props.targetEmployeeId,
    }),
  }
}

/** 既存の所属に記録された指揮命令を、元のperiodとrevisionを保持して渡す。 */
function listAssignmentManagementRelations(
  states: ReadonlyArray<WorkforceStateProps>,
): ReadonlyArray<OrganizationalAuthorityManagementEdgeEvidence> {
  return states.flatMap((state) =>
    WorkforceStateValue.assignments(state).flatMap((assignment) =>
      assignment.managerEmployeeId === null
        ? []
        : [
            authorityEvidence.toOrganizationalAuthorityManagementEdgeEvidence(
              assignment,
              assignment.managerEmployeeId,
              state.asOf,
            ),
          ],
    ),
  )
}

export const managementAuthority = Object.freeze({
  resolveEmployeeManagementAuthority,
  listAssignmentManagementRelations,
})
