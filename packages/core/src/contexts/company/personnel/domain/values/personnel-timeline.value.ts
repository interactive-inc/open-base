import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { type LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import {
  CompanyOperationError,
  CompanyConflictError,
} from "@open-base/core/company/kernel/domain/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { LatestLifecycleScheduleValue } from "@open-base/core/company/workforce/domain/values/latest-lifecycle-schedule.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type PersonnelActionCommand = {
  actionId: string
  employeeId: EmployeeId
  recordedAt: number
  input: PersonnelActionInputValue["action"]
  correction?: {
    mutations: ReadonlyArray<LifecycleVersionMutation>
    alreadyCorrected: boolean
  }
}

type Props = {
  schedule: LifecycleSchedule
  organizationSchedules: ReadonlyArray<LifecycleSchedule>
  departments: ReadonlyArray<OrganizationUnitPeriodValue>
  employees: ReadonlyArray<Readonly<{ id: EmployeeId; code: string }>>
  command: PersonnelActionCommand
}

type Progress = {
  schedule: LifecycleSchedule
  organizationSchedules: ReadonlyArray<LifecycleSchedule>
  readonly mutations: LifecycleVersionMutation[]
  readonly counters: Record<LifecycleVersionMutation["periodType"], number>
}

/** 一つの発令を当てている途中の履歴。発令の種類ごとの判断は読み手が持ち、ここは版の足し方と参照先の解決を受け持つ。 */
export class PersonnelTimelineValue {
  readonly command: PersonnelActionCommand
  private readonly departments: ReadonlyArray<OrganizationUnitPeriodValue>
  private readonly employees: ReadonlyArray<Readonly<{ id: EmployeeId; code: string }>>
  /** 版を足すたびに進む途中経過。渡された履歴は変えず、当てた後の履歴に差し替える。 */
  private readonly progress: Progress

  constructor(props: Props) {
    this.command = props.command
    this.departments = props.departments
    this.employees = props.employees

    this.progress = {
      schedule: new LatestLifecycleScheduleValue(props.schedule),
      organizationSchedules: props.organizationSchedules,
      mutations: [],
      counters: { employment: 0, status: 0, assignment: 0, responsibility: 0 },
    }

    Object.freeze(this)
  }

  get schedule(): LifecycleSchedule {
    return this.progress.schedule
  }

  get organizationSchedules(): ReadonlyArray<LifecycleSchedule> {
    return this.progress.organizationSchedules
  }

  get mutations(): ReadonlyArray<LifecycleVersionMutation> {
    return this.progress.mutations
  }

  newPeriodId(periodType: LifecycleVersionMutation["periodType"]): string {
    this.progress.counters[periodType] += 1

    // 同じ発令から同じ期間の ID を作り、投影を再計算しても同じ行を指す。
    return CompanyIdValue.derive(
      "period",
      this.command.actionId,
      periodType,
      this.progress.counters[periodType],
    )
  }

  recordMutation(mutation: LifecycleVersionMutation): void {
    this.progress.mutations.push(mutation)

    if (mutation.after.employeeId === this.command.employeeId) {
      this.progress.schedule = this.apply(this.schedule, mutation)

      return
    }

    this.progress.organizationSchedules = this.organizationSchedules.map((schedule) =>
      schedule.employments.some((period) => period.employeeId === mutation.after.employeeId)
        ? this.apply(schedule, mutation)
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
      | LifecycleSchedule["employments"][number]
      | LifecycleSchedule["statuses"][number]
      | LifecycleSchedule["assignments"][number]
      | LifecycleSchedule["responsibilities"][number],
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
  ): OrganizationUnitPeriodValue | CompanyOperationError {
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

  employmentAt(date: string): LifecycleSchedule["employments"][number] | CompanyOperationError {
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
  ): LifecycleSchedule["assignments"][number] | CompanyOperationError {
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

  addEmployment(startsOn: string): LifecycleSchedule["employments"][number] {
    const periodId = this.newPeriodId("employment")

    const employment: LifecycleSchedule["employments"][number] = {
      periodId,
      employmentId: WorkforceIdValue.restoreOpaque("employment", periodId),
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
    employment: LifecycleSchedule["employments"][number],
    status: "active" | "leave",
    startsOn: string,
  ): LifecycleSchedule["statuses"][number] {
    const period: LifecycleSchedule["statuses"][number] = {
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
    employment: LifecycleSchedule["employments"][number]
    startsOn: string
    endsOn: string | null
    departmentCode: string
    organizationUnitId: OrganizationUnitId
    assignmentType: "primary" | "concurrent"
    positionTitle: string | null
    managerEmployeeId: EmployeeId | null
  }): LifecycleSchedule["assignments"][number] {
    const period: LifecycleSchedule["assignments"][number] = {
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

  private apply(
    schedule: LifecycleSchedule,
    mutation: LifecycleVersionMutation,
  ): LifecycleSchedule {
    switch (mutation.periodType) {
      case "employment":
        return new LatestLifecycleScheduleValue({
          ...schedule,
          employments: this.replacing(schedule.employments, mutation.after),
        })
      case "status":
        return new LatestLifecycleScheduleValue({
          ...schedule,
          statuses: this.replacing(schedule.statuses, mutation.after),
        })
      case "assignment":
        return new LatestLifecycleScheduleValue({
          ...schedule,
          assignments: this.replacing(schedule.assignments, mutation.after),
        })
      case "responsibility":
        return new LatestLifecycleScheduleValue({
          ...schedule,
          responsibilities: this.replacing(schedule.responsibilities, mutation.after),
        })
    }
  }

  /** 訂正では前の版より小さい番号へ戻すこともあるので、同じ期間の版は番号によらず置き換える。 */
  private replacing<TPeriod extends LifecycleSchedule[keyof LifecycleSchedule][number]>(
    periods: ReadonlyArray<TPeriod>,
    after: TPeriod,
  ): ReadonlyArray<TPeriod> {
    return [...periods.filter((period) => period.periodId !== after.periodId), after]
  }

  private transitionError(message: string): CompanyOperationError {
    return new CompanyConflictError(message, "personnel_action_invalid_transition")
  }
}
