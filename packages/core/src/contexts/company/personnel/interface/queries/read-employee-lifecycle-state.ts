import type { Context } from "@open-base/core/lib/database/execution-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { EmployeeLifecycleReadAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle-read.adapter"
import { ReadEmployeeManagers } from "@open-base/core/company/organization/interface/queries/read-employee-managers"
import { ReadEmployeeWorkforceState } from "@open-base/core/company/organization/interface/queries/read-employee-workforce-state"
import {
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import type { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import type { EmployeeLifecycleStateValue } from "@open-base/core/company/personnel/domain/values/employee-lifecycle-state.value"

type Props = Readonly<{
  employeeId: EmployeeId
  /** 省略すると会社営業日を使う。 */
  asOf?: string
}>

type AssignmentState = NonNullable<EmployeeLifecycleStateValue["primaryAssignment"]>

type ManagedAssignment = AssignmentState & {
  managerEmployeeIds: ReadonlyArray<EmployeeId>
  managerEmployeeCodes: ReadonlyArray<string>
}

type ManagedLifecycleState = Omit<
  EmployeeLifecycleStateValue,
  "primaryAssignment" | "concurrentAssignments" | "reconciledWith"
> & {
  primaryAssignment: ManagedAssignment | null
  concurrentAssignments: ReadonlyArray<ManagedAssignment>
}

type UnitManagers = Exclude<
  Awaited<ReturnType<ReadEmployeeManagers["execute"]>>,
  CompanyOperationError
>

/** 従業員の基準日の人事状態に、所属ごとの組織の名称と上長を添えて返す。 */
export class ReadEmployeeLifecycleState {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ManagedLifecycleState | CompanyOperationError> {
    const asOf = this.resolveDate(props.asOf)

    if (asOf instanceof CompanyOperationError) {
      return asOf
    }

    const current = await new ReadEmployeeWorkforceState(this.c).execute({
      employeeId: props.employeeId,
      asOf,
    })

    if (current instanceof CompanyOperationError) {
      return current
    }

    const state = await this.readState(current.workforce, props.employeeId, asOf)

    if (state instanceof CompanyOperationError) {
      return state
    }

    const managers = await new ReadEmployeeManagers(this.c).execute({
      workforce: current.workforce,
      reportingRelations: current.reportingRelations,
      asOf,
      organizationRevision: current.organizationRevision,
      companyRevision: current.companyRevision,
    })

    if (managers instanceof CompanyOperationError) {
      return managers
    }

    const primaryAssignment =
      state.primaryAssignment === null
        ? null
        : this.attachManagers(state.primaryAssignment, managers)

    if (primaryAssignment instanceof CompanyOperationError) {
      return primaryAssignment
    }

    const concurrentAssignments: ManagedAssignment[] = []

    for (const assignment of state.concurrentAssignments) {
      const managed = this.attachManagers(assignment, managers)

      if (managed instanceof CompanyOperationError) {
        return managed
      }

      concurrentAssignments.push(managed)
    }

    return {
      employeeId: state.employeeId,
      employeeCode: state.employeeCode,
      asOf: state.asOf,
      status: state.status,
      employmentPeriodId: state.employmentPeriodId,
      primaryAssignment,
      concurrentAssignments,
      responsibilities: state.responsibilities,
      responsibilityDepartmentCodes: state.responsibilityDepartmentCodes,
      employeeRevision: state.employeeRevision,
      organizationRevision: state.organizationRevision,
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

  /** 表示用の投影を読み、共通の人事状態と一致することを確かめる。 */
  private async readState(
    workforce: WorkforceStateValue,
    employeeId: EmployeeId,
    asOf: CalendarDate,
  ): Promise<EmployeeLifecycleStateValue | CompanyOperationError> {
    const states = await new EmployeeLifecycleReadAdapter(this.c).findStatesAt([employeeId], asOf)

    if (states instanceof CompanyOperationError) {
      return states
    }

    const projection = states.get(employeeId)

    if (projection === undefined) {
      return new CompanyUnavailableError(
        "人事ライフサイクルの表示状態を解決できません",
        "lifecycle_projection_mismatch",
      )
    }

    const state = projection.reconciledWith(workforce)

    return state instanceof Error
      ? new CompanyUnavailableError(
          "人事ライフサイクルの表示状態が共通状態と一致しません",
          "lifecycle_projection_mismatch",
          { cause: state },
        )
      : state
  }

  private attachManagers(
    assignment: AssignmentState,
    managers: UnitManagers,
  ): ManagedAssignment | CompanyOperationError {
    const unit = managers.get(assignment.organizationUnitId)

    if (unit === undefined) {
      return new CompanyUnavailableError(
        "所属先の組織情報を読み直してください。",
        "lifecycle_projection_mismatch",
      )
    }

    const isSingle = unit.managerEmployeeIds.length === 1

    return {
      ...assignment,
      departmentCode: unit.code,
      departmentName: unit.officialName,
      managerEmployeeId: isSingle ? (unit.managerEmployeeIds[0] ?? null) : null,
      managerEmployeeCode: isSingle ? (unit.managerEmployeeCodes[0] ?? null) : null,
      managerEmployeeIds: unit.managerEmployeeIds,
      managerEmployeeCodes: unit.managerEmployeeCodes,
    }
  }
}
