import {
  type EmployeeId,
  type OrganizationUnitId,
} from "@open-base/core/company/kernel/lib/workforce-id"
import { type PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import {
  type LifecycleVersionMutation,
  type LifecycleSchedule,
  type EmploymentPeriod,
  type EmployeeStatusPeriod,
  type OrgAssignmentPeriod,
  type OrgResponsibilityPeriod,
} from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import {
  type LifecycleDepartmentReference,
  type LifecycleEmployeeReference,
} from "@open-base/core/company/organization/domain/values/lifecycle-references.value"
import { workforceSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import {
  CompanyOperationError,
  CompanyConflictError,
} from "@open-base/core/company/kernel/domain/errors"
import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import { applyLifecycleMutations } from "@open-base/core/company/personnel/lib/lifecycle-mutations"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

type PersonnelActionCommand = {
  actionId: string
  employeeId: EmployeeId
  recordedAt: number
  input: PersonnelActionInput
  correction?: {
    mutations: ReadonlyArray<LifecycleVersionMutation>
    alreadyCorrected: boolean
  }
}

export type ProjectPersonnelActionProps = {
  schedule: LifecycleSchedule
  organizationSchedules: ReadonlyArray<LifecycleSchedule>
  departments: ReadonlyArray<LifecycleDepartmentReference>
  employees: ReadonlyArray<LifecycleEmployeeReference>
  command: PersonnelActionCommand
}

export class PersonnelTimeline {
  readonly command: PersonnelActionCommand
  readonly departments: ReadonlyArray<LifecycleDepartmentReference>
  readonly employees: ReadonlyArray<LifecycleEmployeeReference>
  readonly mutations: LifecycleVersionMutation[] = []
  private readonly counters = { employment: 0, status: 0, assignment: 0, responsibility: 0 }
  schedule: LifecycleSchedule
  organizationSchedules: ReadonlyArray<LifecycleSchedule>
  constructor(props: ProjectPersonnelActionProps) {
    this.command = props.command
    this.departments = props.departments
    this.employees = props.employees
    this.schedule = workforceSchedule.normalizeWorkforceSchedule(props.schedule)
    this.organizationSchedules = props.organizationSchedules
  }
  private transitionError(message: string): CompanyOperationError {
    return new CompanyConflictError(message, "personnel_action_invalid_transition")
  }

  newPeriodId(periodType: keyof PersonnelTimeline["counters"]): string {
    this.counters[periodType] += 1

    // 同じ発令から同じ期間の ID を作り、投影を再計算しても同じ行を指す。
    return companyId.generateCompanyId(
      "period",
      this.command.actionId,
      periodType,
      this.counters[periodType],
    )
  }

  recordMutation(mutation: LifecycleVersionMutation): void {
    this.mutations.push(mutation)

    if (mutation.after.employeeId === this.command.employeeId) {
      this.schedule = applyLifecycleMutations(this.schedule, [mutation])

      return
    }

    this.organizationSchedules = this.organizationSchedules.map((schedule) =>
      schedule.employments.some((period) => period.employeeId === mutation.after.employeeId)
        ? applyLifecycleMutations(schedule, [mutation])
        : schedule,
    )
  }

  revisedPeriod<T extends { revision: number }>(period: T, changes: Partial<T>): T {
    return {
      ...period,
      ...changes,
      revision: period.revision + 1,
      recordedByActionId: this.command.actionId,
      recordedAt: this.command.recordedAt,
    }
  }

  closePeriod<
    T extends
      | EmploymentPeriod
      | EmployeeStatusPeriod
      | OrgAssignmentPeriod
      | OrgResponsibilityPeriod,
  >(periodType: LifecycleVersionMutation["periodType"], period: T, endsOn: string): void {
    const after = this.revisedPeriod(period, {
      endsOn: period.startsOn >= endsOn ? period.endsOn : endsOn,
      isVoid: period.startsOn >= endsOn,
    } as Partial<T>)

    this.recordMutation({
      periodType,
      before: period,
      after,
    } as LifecycleVersionMutation)
  }

  department(
    code: string,
    requireActive = true,
  ): LifecycleDepartmentReference | CompanyOperationError {
    const input =
      this.command.input.kind === "corrected"
        ? this.command.input.replacementAction
        : this.command.input

    const date = input.kind === "retired" ? input.retirementOn : input.eventOn

    const references = this.departments.filter(
      (candidate) =>
        candidate.code === code &&
        !candidate.isVoid &&
        candidate.startsOn <= date &&
        (candidate.endsOn === null ||
          date < candidate.endsOn ||
          (!requireActive && date === candidate.endsOn)),
    )

    const active = references.filter(
      (candidate) => candidate.endsOn === null || date < candidate.endsOn,
    )

    const candidates = active.length === 0 ? references : active

    if (candidates.length !== 1 || candidates[0] === undefined) {
      return new CompanyConflictError("利用できない部署が指定されています", "department_not_active")
    }

    return candidates[0]
  }

  employeeId(code: string | null): EmployeeId | null | CompanyOperationError {
    if (code === null) {
      return null
    }

    const reference = this.employees.find((candidate) => candidate.code === code)

    return (
      reference?.id ?? new CompanyConflictError("直属上司が見つかりません", "manager_not_active")
    )
  }

  employeeCode(id: EmployeeId | null): string | null {
    if (id === null) {
      return null
    }

    return this.employees.find((candidate) => candidate.id === id)?.code ?? null
  }

  employmentAt(date: string): EmploymentPeriod | CompanyOperationError {
    return (
      this.schedule.employments.find(
        (period) =>
          period.employeeId === this.command.employeeId &&
          new HalfOpenPeriod(period).containsDate(date),
      ) ?? this.transitionError("対象日に有効な雇用期間がありません")
    )
  }

  assignmentAt(
    date: string,
    organizationUnitId: OrganizationUnitId,
    assignmentType: "primary" | "concurrent",
  ): OrgAssignmentPeriod | CompanyOperationError {
    return (
      this.schedule.assignments.find(
        (period) =>
          period.employeeId === this.command.employeeId &&
          period.organizationUnitId === organizationUnitId &&
          period.assignmentType === assignmentType &&
          new HalfOpenPeriod(period).containsDate(date),
      ) ?? this.transitionError("対象日に有効な所属期間がありません")
    )
  }

  addEmployment(startsOn: string): EmploymentPeriod {
    const periodId = this.newPeriodId("employment")

    const employment: EmploymentPeriod = {
      periodId,
      employmentId: restoreOpaqueWorkforceId("employment", periodId),
      revision: 1,
      employeeId: this.command.employeeId,
      startsOn,
      endsOn: null,
      isVoid: false,
      recordedByActionId: this.command.actionId,
      recordedAt: this.command.recordedAt,
    }

    this.recordMutation({
      periodType: "employment",
      before: null,
      after: employment,
    })

    return employment
  }

  addStatus(
    employment: EmploymentPeriod,
    status: "active" | "leave",
    startsOn: string,
  ): EmployeeStatusPeriod {
    const period: EmployeeStatusPeriod = {
      periodId: this.newPeriodId("status"),
      revision: 1,
      employmentPeriodId: employment.employmentId,
      employeeId: this.command.employeeId,
      status,
      startsOn,
      endsOn: employment.endsOn,
      isVoid: false,
      recordedByActionId: this.command.actionId,
      recordedAt: this.command.recordedAt,
    }

    this.recordMutation({
      periodType: "status",
      before: null,
      after: period,
    })

    return period
  }

  addAssignment(props: {
    employment: EmploymentPeriod
    startsOn: string
    endsOn: string | null
    departmentCode: string
    organizationUnitId: OrganizationUnitId
    assignmentType: "primary" | "concurrent"
    positionTitle: string | null
    managerEmployeeId: EmployeeId | null
  }): OrgAssignmentPeriod {
    const period: OrgAssignmentPeriod = {
      periodId: this.newPeriodId("assignment"),
      revision: 1,
      employmentPeriodId: props.employment.employmentId,
      employeeId: this.command.employeeId,
      organizationUnitId: props.organizationUnitId,
      departmentCode: props.departmentCode,
      assignmentType: props.assignmentType,
      positionTitle: props.positionTitle,
      managerEmployeeId: props.managerEmployeeId,
      startsOn: props.startsOn,
      endsOn: props.endsOn,
      isVoid: false,
      recordedByActionId: this.command.actionId,
      recordedAt: this.command.recordedAt,
    }

    this.recordMutation({
      periodType: "assignment",
      before: null,
      after: period,
    })

    return period
  }

  reverseCorrectionMutations(): CompanyOperationError | undefined {
    const correction = this.command.correction

    if (correction === undefined) {
      return this.transitionError("訂正対象の変更内容がありません")
    }

    if (correction.alreadyCorrected) {
      return new CompanyConflictError(
        "この発令は既に訂正されています",
        "personnel_action_already_corrected",
      )
    }

    for (const mutation of [...correction.mutations].reverse()) {
      const collection = this.organizationWithTarget().flatMap<LifecycleVersionMutation["after"]>(
        (schedule) =>
          mutation.periodType === "employment"
            ? schedule.employments
            : mutation.periodType === "status"
              ? schedule.statuses
              : mutation.periodType === "assignment"
                ? schedule.assignments
                : schedule.responsibilities,
      )

      // void期間は表示用scheduleから除かれるが、訂正時には元の版を使って復元する。
      // その後に別の版が保存されていれば、追記時のrevision制約が復元を拒否する。
      const current =
        collection.find((period) => period.periodId === mutation.after.periodId) ??
        (mutation.after.isVoid ? mutation.after : undefined)

      if (
        current === undefined ||
        (current.recordedByActionId !== this.command.actionId &&
          current.revision !== mutation.after.revision)
      ) {
        return new CompanyConflictError(
          "訂正対象の期間は後続の発令で更新されています",
          "personnel_action_stale",
        )
      }

      const after =
        mutation.before === null
          ? this.revisedPeriod(current, { isVoid: true })
          : this.revisedPeriod(current, {
              ...mutation.before,
              isVoid: mutation.before.isVoid,
            })

      this.recordMutation({
        periodType: mutation.periodType,
        before: current,
        after,
      } as LifecycleVersionMutation)
    }

    return undefined
  }

  organizationWithTarget(): ReadonlyArray<LifecycleSchedule> {
    const otherSchedules = this.organizationSchedules.filter(
      (schedule) =>
        ![
          ...schedule.employments,
          ...schedule.statuses,
          ...schedule.assignments,
          ...schedule.responsibilities,
        ].some((period) => period.employeeId === this.command.employeeId),
    )

    return [...otherSchedules, this.schedule]
  }
}
