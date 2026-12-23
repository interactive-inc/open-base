import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

type AssignmentState = {
  periodId: WorkforcePeriodId
  employmentPeriodId: EmploymentId
  organizationUnitId: OrganizationUnitId
  departmentCode: string
  departmentName: string
  assignmentType: "primary" | "concurrent"
  positionTitle: string | null
  managerEmployeeId: EmployeeId | null
  managerEmployeeCode: string | null
  startsOn: string
  endsOn: string | null
}

type ResponsibilityState = {
  periodId: WorkforcePeriodId
  employmentPeriodId: EmploymentId
  organizationUnitId: OrganizationUnitId
  departmentCode: string
  startsOn: string
  endsOn: string | null
}

type Props = Readonly<{
  employeeId: EmployeeId
  employeeCode: string
  asOf: string
  status: "prehire" | "active" | "leave" | "retired"
  employmentPeriodId: EmploymentId | null
  primaryAssignment: AssignmentState | null
  concurrentAssignments: ReadonlyArray<AssignmentState>
  responsibilities: ReadonlyArray<ResponsibilityState>
  responsibilityDepartmentCodes: ReadonlyArray<string>
  employeeRevision: number
  organizationRevision: number
}>

/** 基準日の従業員の人事の状態。共通の状態に、表示に使う部署の名称と、更新の前に確かめる版の番号を添える。 */
export class EmployeeLifecycleStateValue {
  readonly employeeId
  readonly employeeCode
  readonly asOf
  readonly status
  readonly employmentPeriodId
  readonly primaryAssignment
  readonly concurrentAssignments
  readonly responsibilities
  readonly responsibilityDepartmentCodes
  readonly employeeRevision
  readonly organizationRevision

  constructor(props: Props) {
    this.employeeId = props.employeeId
    this.employeeCode = props.employeeCode
    this.asOf = props.asOf
    this.status = props.status
    this.employmentPeriodId = props.employmentPeriodId
    this.primaryAssignment = props.primaryAssignment
    this.concurrentAssignments = props.concurrentAssignments
    this.responsibilities = props.responsibilities
    this.responsibilityDepartmentCodes = props.responsibilityDepartmentCodes
    this.employeeRevision = props.employeeRevision
    this.organizationRevision = props.organizationRevision
    Object.freeze(this)
  }

  /** 判断の正本は共通の状態に置く。別に読んだこの状態と期間が一つでも食い違えば、表示に使わせない。 */
  reconciledWith(workforce: WorkforceStateValue): EmployeeLifecycleStateValue | Error {
    if (this.employmentPeriodId !== workforce.employmentId) {
      return new Error("workforce employment differs from the lifecycle projection")
    }

    const primaryAssignment =
      workforce.primaryAssignment === null ? null : this.findAssignment(workforce.primaryAssignment)

    if (primaryAssignment instanceof Error) {
      return primaryAssignment
    }

    const concurrentAssignments: AssignmentState[] = []

    for (const assignment of workforce.concurrentAssignments) {
      const resolved = this.findAssignment(assignment)

      if (resolved instanceof Error) {
        return resolved
      }

      concurrentAssignments.push(resolved)
    }

    if (this.assignments.length !== concurrentAssignments.length + (primaryAssignment ? 1 : 0)) {
      return new Error("lifecycle projection contains an assignment absent from workforce state")
    }

    const responsibilityDepartmentCodes = this.reconciledDepartmentCodes(workforce)

    if (responsibilityDepartmentCodes instanceof Error) {
      return responsibilityDepartmentCodes
    }

    return new EmployeeLifecycleStateValue({
      employeeId: this.employeeId,
      employeeCode: this.employeeCode,
      asOf: workforce.asOf,
      status: EmployeeLifecycleStateValue.statusOf(workforce.status),
      employmentPeriodId: workforce.employmentId,
      primaryAssignment,
      concurrentAssignments,
      responsibilities: this.responsibilities,
      responsibilityDepartmentCodes,
      employeeRevision: this.employeeRevision,
      organizationRevision: this.organizationRevision,
    })
  }

  private get assignments(): ReadonlyArray<AssignmentState> {
    return [
      ...(this.primaryAssignment === null ? [] : [this.primaryAssignment]),
      ...this.concurrentAssignments,
    ]
  }

  private findAssignment(assignment: OrgAssignmentPeriod): AssignmentState | Error {
    const found = this.assignments.find((candidate) => candidate.periodId === assignment.periodId)

    if (
      found === undefined ||
      found.employmentPeriodId !== assignment.employmentId ||
      found.organizationUnitId !== assignment.organizationUnitId ||
      found.assignmentType !== assignment.assignmentType.toLowerCase() ||
      found.positionTitle !== assignment.positionTitle ||
      found.startsOn !== assignment.startsOn ||
      found.endsOn !== assignment.endsOn ||
      found.managerEmployeeId !== assignment.managerEmployeeId
    ) {
      return new Error("workforce assignment differs from the lifecycle projection")
    }

    return found
  }

  private reconciledDepartmentCodes(workforce: WorkforceStateValue): ReadonlyArray<string> | Error {
    const departmentCodes: string[] = []
    const matchedPeriods = new Set<string>()

    for (const responsibility of workforce.responsibilities) {
      // 部署コードの一覧は部署の管理の責任だけを表す。
      if (responsibility.responsibilityType !== "MANAGER") {
        continue
      }

      const found = this.responsibilities.find(
        (candidate) => candidate.periodId === responsibility.periodId,
      )

      if (
        found === undefined ||
        found.employmentPeriodId !== responsibility.employmentId ||
        found.organizationUnitId !== responsibility.organizationUnitId ||
        found.startsOn !== responsibility.startsOn ||
        found.endsOn !== responsibility.endsOn
      ) {
        return new Error("workforce responsibility differs from the lifecycle projection")
      }

      matchedPeriods.add(found.periodId)
      departmentCodes.push(found.departmentCode)
    }

    departmentCodes.sort()

    const projectedCodes = [...this.responsibilityDepartmentCodes].sort()

    if (
      departmentCodes.length !== projectedCodes.length ||
      matchedPeriods.size !== this.responsibilities.length ||
      departmentCodes.some((departmentCode, index) => departmentCode !== projectedCodes[index])
    ) {
      return new Error("workforce responsibilities differ from the lifecycle projection")
    }

    return departmentCodes
  }

  private static statusOf(status: EmploymentStatus): Props["status"] {
    if (status === "PRE_HIRE") {
      return "prehire"
    }

    if (status === "ACTIVE") {
      return "active"
    }

    if (status === "ON_LEAVE") {
      return "leave"
    }

    return "retired"
  }
}
