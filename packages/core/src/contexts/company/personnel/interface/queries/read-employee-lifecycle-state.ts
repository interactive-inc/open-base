import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import {
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { WorkforceDayValue } from "@open-base/core/company/organization/domain/values/workforce-day.value"
import { ReadWorkforceDay } from "@open-base/core/company/organization/interface/queries/read-workforce-day"
import type { AssignmentPeriod } from "@open-base/core/company/workforce/domain/values/assignment-period.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  employeeId: EmployeeId
  /** 省略すると会社営業日を使う。 */
  asOf?: string
}>

type AssignmentState = Readonly<{
  periodId: string
  employmentPeriodId: string
  departmentCode: string
  departmentName: string
  assignmentType: "primary" | "concurrent"
  positionTitle: string | null
  /** 上長が一人だけのとき、その従業員番号。 */
  managerEmployeeCode: string | null
  managerEmployeeCodes: ReadonlyArray<string>
  managerEmployeeIds: ReadonlyArray<string>
  startsOn: string
  endsOn: string | null
}>

type LifecycleState = Readonly<{
  employeeCode: string | null
  asOf: string
  status: "prehire" | "active" | "leave" | "retired"
  employmentPeriodId: string | null
  primaryAssignment: AssignmentState | null
  concurrentAssignments: ReadonlyArray<AssignmentState>
  responsibilityDepartmentCodes: ReadonlyArray<string>
  employeeRevision: number
  organizationRevision: number
}>

/** 従業員の基準日の人事状態に、所属ごとの組織の名称と上長を添えて返す。部署の名称は基準日のものを使う。 */
export class ReadEmployeeLifecycleState {
  private static readonly STATUSES = {
    PRE_HIRE: "prehire",
    ACTIVE: "active",
    ON_LEAVE: "leave",
    TERMINATED: "retired",
  } as const satisfies Record<EmploymentStatus, LifecycleState["status"]>

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<LifecycleState | CompanyOperationError> {
    const asOf = this.resolveDate(props.asOf)

    if (asOf instanceof CompanyOperationError) {
      return asOf
    }

    const day = await new ReadWorkforceDay(this.c).execute({ employeeId: props.employeeId, asOf })

    if (day instanceof CompanyOperationError) {
      return day
    }

    const employee = day.findEmployee(props.employeeId)

    if (employee === undefined) {
      return new CompanyNotFoundError("従業員が見つかりません", "employee_not_found")
    }

    if (
      employee.assignments.some(
        (assignment) => day.findUnit(assignment.organizationUnitId) === undefined,
      )
    ) {
      return new CompanyUnavailableError(
        "所属先の組織情報を読み直してください。",
        "lifecycle_projection_mismatch",
      )
    }

    return {
      employeeCode: day.codeOf(props.employeeId),
      asOf,
      status: ReadEmployeeLifecycleState.STATUSES[employee.status],
      employmentPeriodId: employee.employmentId,
      primaryAssignment:
        employee.primaryAssignment === null ? null : this.describe(day, employee.primaryAssignment),
      concurrentAssignments: employee.concurrentAssignments.map((assignment) =>
        this.describe(day, assignment),
      ),
      responsibilityDepartmentCodes: employee.responsibilities
        .filter((responsibility) => responsibility.responsibilityType === "MANAGER")
        .flatMap((responsibility) => day.findUnit(responsibility.organizationUnitId)?.code ?? [])
        .toSorted(),
      employeeRevision: day.revisionOf(props.employeeId),
      organizationRevision: day.organizationRevision,
    }
  }

  private describe(day: WorkforceDayValue, assignment: AssignmentPeriod): AssignmentState {
    const unit = day.findUnit(assignment.organizationUnitId)

    const managerEmployeeIds = [
      ...new Set(
        day.managementRelations
          .filter(
            (relation) =>
              relation.employeeId === assignment.employeeId &&
              relation.organizationUnitId === assignment.organizationUnitId,
          )
          .map((relation) => relation.managerEmployeeId),
      ),
    ].toSorted()

    const managerEmployeeCodes = managerEmployeeIds
      .flatMap((employeeId) => day.codeOf(employeeId) ?? [])
      .toSorted()

    return {
      periodId: assignment.periodId,
      employmentPeriodId: assignment.employmentId,
      departmentCode: unit?.code ?? "",
      departmentName: unit?.officialName ?? "",
      assignmentType: assignment.assignmentType === "PRIMARY" ? "primary" : "concurrent",
      positionTitle: assignment.positionTitle,
      managerEmployeeCode:
        managerEmployeeIds.length === 1 ? (managerEmployeeCodes[0] ?? null) : null,
      managerEmployeeCodes,
      managerEmployeeIds,
      startsOn: assignment.startsOn,
      endsOn: assignment.endsOn,
    }
  }

  private resolveDate(asOf: string | undefined): CalendarDate | CompanyOperationError {
    if (asOf !== undefined) {
      return CalendarDateValue.isValid(asOf)
        ? asOf
        : new CompanyValidationError("as_of が不正です", "personnel_action_invalid")
    }

    const businessDate = new ResolveCompanyBusinessDateService().resolve({
      now: this.c.env.NOW ?? new Date().toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    return typeof businessDate === "string"
      ? businessDate
      : new CompanyUnavailableError("会社営業日を解決できません", "company_timezone_unavailable", {
          cause: businessDate,
        })
  }
}
