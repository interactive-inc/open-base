import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import type { AssignmentPeriod } from "@open-base/core/company/workforce/domain/values/assignment-period.value"
import type { ResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/responsibility-period.value"

type Props = Readonly<{
  employeeId: EmployeeId
  asOf: CalendarDate
  status: EmploymentStatus
  /** 在籍している雇用。入社前と退職後は null。 */
  employmentId: EmploymentId | null
  primaryAssignment: AssignmentPeriod | null
  concurrentAssignments: ReadonlyArray<AssignmentPeriod>
  responsibilities: ReadonlyArray<ResponsibilityPeriod>
}>

/** 一人の従業員の、ある日の在籍、所属、責任。 */
export class WorkforceStateValue {
  readonly employeeId: Props["employeeId"]
  readonly asOf: Props["asOf"]
  readonly status: Props["status"]
  readonly employmentId: Props["employmentId"]
  readonly primaryAssignment: Props["primaryAssignment"]
  readonly concurrentAssignments: Props["concurrentAssignments"]
  readonly responsibilities: Props["responsibilities"]

  private constructor(props: Props) {
    this.employeeId = props.employeeId
    this.asOf = props.asOf
    this.status = props.status
    this.employmentId = props.employmentId
    this.primaryAssignment = props.primaryAssignment
    this.concurrentAssignments = Object.freeze([...props.concurrentAssignments])
    this.responsibilities = Object.freeze([...props.responsibilities])
    Object.freeze(this)
  }

  /**
   * その日に有効な所属と責任のうち、在籍している雇用のものだけを残す。所属していない部署への責任は、判断の
   * 資格にしない。主務が二つあれば、どちらかを選ばずに断る。
   */
  static create(
    props: Omit<Props, "primaryAssignment" | "concurrentAssignments"> &
      Readonly<{ assignments: ReadonlyArray<AssignmentPeriod> }>,
  ): WorkforceStateValue | WorkforceStateResolutionError {
    const assignments = props.assignments
      .filter((assignment) => assignment.employmentId === props.employmentId)
      .toSorted(WorkforceStateValue.comparePeriods)

    const primary = assignments.filter((assignment) => assignment.assignmentType === "PRIMARY")

    if (primary.length > 1) {
      return new WorkforceStateResolutionError()
    }

    return new WorkforceStateValue({
      employeeId: props.employeeId,
      asOf: props.asOf,
      status: props.status,
      employmentId: props.employmentId,
      primaryAssignment: primary[0] ?? null,
      concurrentAssignments: assignments.filter(
        (assignment) => assignment.assignmentType === "CONCURRENT",
      ),
      responsibilities: props.responsibilities
        .filter((responsibility) =>
          assignments.some(
            (assignment) => assignment.organizationUnitId === responsibility.organizationUnitId,
          ),
        )
        .toSorted(WorkforceStateValue.comparePeriods),
    })
  }

  /** 組織上の判断に加われる状態か。休職中も在籍に数える。 */
  get isEligible(): boolean {
    return this.employmentId !== null
  }

  /** 主務を先頭にした全ての所属。 */
  get assignments(): ReadonlyArray<AssignmentPeriod> {
    return [
      ...(this.primaryAssignment === null ? [] : [this.primaryAssignment]),
      ...this.concurrentAssignments,
    ]
  }

  private static comparePeriods(
    this: void,
    left: Pick<AssignmentPeriod, "startsOn" | "periodId">,
    right: Pick<AssignmentPeriod, "startsOn" | "periodId">,
  ): number {
    return (
      left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId)
    )
  }
}
