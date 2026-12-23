import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ManagementGraphValue } from "@open-base/core/company/organization/domain/values/management-graph.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

type Props = Readonly<{
  directManager: boolean
  departmentManager: boolean
  managementChain: boolean
}>

/** 一人の従業員が、別の従業員に対して組織上持つ管理の範囲。操作の権限は含めない。 */
export class EmployeeManagementAuthorityValue {
  readonly directManager: boolean
  readonly departmentManager: boolean
  readonly managementChain: boolean

  constructor(props: Props) {
    this.directManager = props.directManager
    this.departmentManager = props.departmentManager
    this.managementChain = props.managementChain
    Object.freeze(this)
  }

  /** 検証済みの同じ時点の状態から求める。本人と、在籍していない相手には範囲を持たない。 */
  static resolve(
    props: Readonly<{
      states: ReadonlyArray<WorkforceStateValue>
      managementRelations: ReadonlyArray<
        Readonly<{ employeeId: EmployeeId; managerEmployeeId: EmployeeId }>
      >
      actorEmployeeId: EmployeeId
      targetEmployeeId: EmployeeId
    }>,
  ): EmployeeManagementAuthorityValue {
    const actor = props.states.find((state) => state.employeeId === props.actorEmployeeId)
    const target = props.states.find((state) => state.employeeId === props.targetEmployeeId)

    if (
      props.actorEmployeeId === props.targetEmployeeId ||
      actor === undefined ||
      !actor.isEligible ||
      target === undefined ||
      !target.isEligible
    ) {
      return new EmployeeManagementAuthorityValue({
        directManager: false,
        departmentManager: false,
        managementChain: false,
      })
    }

    const targetUnitIds = new Set(
      target.assignments.map((assignment) => assignment.organizationUnitId),
    )

    return new EmployeeManagementAuthorityValue({
      directManager: props.managementRelations.some(
        (relation) =>
          relation.employeeId === props.targetEmployeeId &&
          relation.managerEmployeeId === props.actorEmployeeId,
      ),
      departmentManager: actor.responsibilities.some(
        (responsibility) =>
          responsibility.responsibilityType === "MANAGER" &&
          targetUnitIds.has(responsibility.organizationUnitId),
      ),
      managementChain: new ManagementGraphValue({
        relations: props.managementRelations,
      }).isManagedBy({
        employeeId: props.targetEmployeeId,
        managerEmployeeId: props.actorEmployeeId,
        eligibleEmployeeIds: new Set(
          props.states.filter((state) => state.isEligible).map((state) => state.employeeId),
        ),
      }),
    })
  }
}
