import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { OrganizationLifecycleValue } from "@open-base/core/company/organization/domain/values/organization-lifecycle.value"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"
import { PersonnelTimelineValue } from "@open-base/core/company/personnel/domain/values/personnel-timeline.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/values/personnel-action-projection.value"

type PersonnelActionInput = PersonnelActionInputValue["action"]
type PersonnelActionSummary = PersonnelActionSummaryValue["detail"]

type Props = Readonly<{
  schedule: LifecycleSchedule
  organizationSchedules: ReadonlyArray<LifecycleSchedule>
  departments: ReadonlyArray<OrganizationUnitPeriodValue>
  employees: ReadonlyArray<Readonly<{ id: EmployeeId; code: string }>>
  command: Readonly<{
    actionId: string
    employeeId: EmployeeId
    recordedAt: number
    input: PersonnelActionInput
    /** 訂正で戻す発令が足した版。訂正でない発令は持たない。 */
    correction?: Readonly<{
      mutations: ReadonlyArray<LifecycleVersionMutation>
      alreadyCorrected: boolean
    }>
  }>
}>

/** 人事発令を今の履歴に当て、足す版と要約を求める。当てた後の履歴が組織の規則に反すれば発令を断る。 */
export class ProjectPersonnelActionService {
  private transitionError(message: string): CompanyOperationError {
    return new CompanyConflictError(message, "personnel_action_invalid_transition")
  }

  private projectHireOrRehire(
    context: PersonnelTimelineValue,
    input: Extract<PersonnelActionInput, { kind: "hire" | "rehire" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    const employment = context.addEmployment(input.eventOn)

    context.addStatus(employment, "active", input.eventOn)

    const departmentCode = input.departmentCode ?? null
    let snapshot: { code: string; name: string } | null = null

    if (departmentCode !== null) {
      const departmentReference = context.department(departmentCode)

      if (departmentReference instanceof CompanyOperationError) {
        return departmentReference
      }

      const managerId = context.employeeId(input.managerEmployeeCode ?? null)

      if (managerId instanceof CompanyOperationError) {
        return managerId
      }

      context.addAssignment({
        employment,
        startsOn: input.eventOn,
        endsOn: employment.endsOn,
        departmentCode,
        organizationUnitId: departmentReference.organizationUnitId,
        assignmentType: "primary",
        positionTitle: input.positionTitle ?? null,
        managerEmployeeId: managerId,
      })

      snapshot = { code: departmentReference.code, name: departmentReference.officialName }
    }

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      department: snapshot,
      positionTitle: input.positionTitle ?? null,
      managerEmployeeCode: input.managerEmployeeCode ?? null,
      status: "active",
      employmentType: input.employmentType,
    }).detail
  }

  private projectAssignmentStart(
    context: PersonnelTimelineValue,
    input: Extract<
      PersonnelActionInput,
      { kind: "primary_assignment_started" | "concurrent_assignment_started" | "transferred" }
    >,
  ): PersonnelActionSummary | CompanyOperationError {
    const employment = context.employmentAt(input.eventOn)

    if (employment instanceof CompanyOperationError) {
      return employment
    }

    const departmentReference = context.department(input.departmentCode)

    if (departmentReference instanceof CompanyOperationError) {
      return departmentReference
    }

    const managerId = context.employeeId(input.managerEmployeeCode)

    if (managerId instanceof CompanyOperationError) {
      return managerId
    }

    const assignmentType = input.kind === "concurrent_assignment_started" ? "concurrent" : "primary"

    const current =
      input.kind === "transferred"
        ? context.schedule.assignments.find(
            (period) =>
              period.employeeId === context.command.employeeId &&
              period.assignmentType === "primary" &&
              new HalfOpenPeriod(period).containsDate(input.eventOn),
          )
        : undefined

    if (input.kind === "transferred") {
      if (current === undefined) {
        return this.transitionError("異動元の主所属がありません")
      }

      context.closePeriod("assignment", current, input.eventOn)
    }

    context.addAssignment({
      employment,
      startsOn: input.eventOn,
      endsOn: current?.endsOn ?? employment.endsOn,
      departmentCode: input.departmentCode,
      organizationUnitId: departmentReference.organizationUnitId,
      assignmentType,
      positionTitle: input.positionTitle,
      managerEmployeeId: managerId,
    })

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
      assignmentType,
      positionTitle: input.positionTitle,
      managerEmployeeCode: input.managerEmployeeCode,
    }).detail
  }

  private projectAssignmentEnd(
    context: PersonnelTimelineValue,
    input: Extract<PersonnelActionInput, { kind: "assignment_ended" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    const departmentReference = context.department(input.departmentCode, false)

    if (departmentReference instanceof CompanyOperationError) {
      return departmentReference
    }

    const current = context.assignmentAt(
      input.eventOn,
      departmentReference.organizationUnitId,
      input.assignmentType,
    )

    if (current instanceof CompanyOperationError) {
      return current
    }

    context.closePeriod("assignment", current, input.eventOn)

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
      assignmentType: input.assignmentType,
    }).detail
  }

  private projectAssignmentAttributeChange(
    context: PersonnelTimelineValue,
    input: Extract<PersonnelActionInput, { kind: "position_changed" | "manager_changed" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    const employment = context.employmentAt(input.eventOn)

    if (employment instanceof CompanyOperationError) {
      return employment
    }

    const departmentReference = context.department(input.departmentCode, false)

    if (departmentReference instanceof CompanyOperationError) {
      return departmentReference
    }

    const current = context.assignmentAt(
      input.eventOn,
      departmentReference.organizationUnitId,
      input.assignmentType,
    )

    if (current instanceof CompanyOperationError) {
      return current
    }

    const nextManagerId =
      input.kind === "manager_changed"
        ? context.employeeId(input.managerEmployeeCode)
        : current.managerEmployeeId

    if (nextManagerId instanceof CompanyOperationError) {
      return nextManagerId
    }

    context.closePeriod("assignment", current, input.eventOn)

    context.addAssignment({
      employment,
      startsOn: input.eventOn,
      endsOn: current.endsOn,
      departmentCode: departmentReference.code,
      organizationUnitId: current.organizationUnitId,
      assignmentType: current.assignmentType,
      positionTitle:
        input.kind === "position_changed" ? input.positionTitle : current.positionTitle,
      managerEmployeeId: nextManagerId,
    })

    if (input.kind === "position_changed") {
      return PersonnelActionSummaryValue.restore({
        kind: input.kind,
        eventOn: input.eventOn,
        department: { code: departmentReference.code, name: departmentReference.officialName },
        assignmentType: input.assignmentType,
        previousPositionTitle: current.positionTitle,
        positionTitle: input.positionTitle,
        changeType: input.changeType,
      }).detail
    }

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
      assignmentType: input.assignmentType,
      previousManagerEmployeeCode: context.employeeCode(current.managerEmployeeId),
      managerEmployeeCode: input.managerEmployeeCode,
    }).detail
  }

  private projectStatusChange(
    context: PersonnelTimelineValue,
    input: Extract<PersonnelActionInput, { kind: "leave_started" | "returned" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    const employment = context.employmentAt(input.eventOn)

    if (employment instanceof CompanyOperationError) {
      return employment
    }

    const current = context.schedule.statuses.find(
      (period) =>
        period.employeeId === context.command.employeeId &&
        new HalfOpenPeriod(period).containsDate(input.eventOn),
    )

    const requiredStatus = input.kind === "leave_started" ? "active" : "leave"
    const nextStatus = input.kind === "leave_started" ? "leave" : "active"

    if (current === undefined || current.status !== requiredStatus) {
      return this.transitionError("現在の状態からこの発令へ遷移できません")
    }

    context.closePeriod("status", current, input.eventOn)
    context.addStatus(employment, nextStatus, input.eventOn)

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      status: nextStatus,
    }).detail
  }

  private projectResponsibility(
    context: PersonnelTimelineValue,
    input: Extract<
      PersonnelActionInput,
      { kind: "department_responsibility_started" | "department_responsibility_ended" }
    >,
  ): PersonnelActionSummary | CompanyOperationError {
    const departmentReference = context.department(
      input.departmentCode,
      input.kind === "department_responsibility_started",
    )

    if (departmentReference instanceof CompanyOperationError) {
      return departmentReference
    }

    if (input.kind === "department_responsibility_started") {
      const employment = context.employmentAt(input.eventOn)

      if (employment instanceof CompanyOperationError) {
        return employment
      }

      const period: LifecycleSchedule["responsibilities"][number] = {
        periodId: context.newPeriodId("responsibility"),
        revision: 1,
        employmentId: employment.employmentId,
        departmentCode: input.departmentCode,
        organizationUnitId: departmentReference.organizationUnitId,
        responsibilityType: "department_manager",
        employeeId: context.command.employeeId,
        startsOn: input.eventOn,
        endsOn: employment.endsOn,
        isVoid: false,
        recordedByActionId: context.command.actionId,
        recordedAt: context.command.recordedAt,
      }

      context.recordMutation({
        periodType: "responsibility",
        before: null,
        after: period,
      })
    } else {
      const current = context.schedule.responsibilities.find(
        (period) =>
          period.employeeId === context.command.employeeId &&
          WorkforceResponsibilityTypeValue.fromPersonnelAction(period.responsibilityType).type ===
            "MANAGER" &&
          period.organizationUnitId === departmentReference.organizationUnitId &&
          new HalfOpenPeriod(period).containsDate(input.eventOn),
      )

      if (current === undefined) {
        return this.transitionError("対象日に有効な部署責任期間がありません")
      }

      context.closePeriod("responsibility", current, input.eventOn)
    }

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
    }).detail
  }

  private projectRetirement(
    context: PersonnelTimelineValue,
    input: Extract<PersonnelActionInput, { kind: "retired" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    const employment = context.employmentAt(input.retirementOn)

    if (employment instanceof CompanyOperationError) {
      return employment
    }

    const retirementDate = CalendarDateValue.create(input.retirementOn)
    const endsOn = retirementDate instanceof Error ? retirementDate : retirementDate.next()

    if (typeof endsOn !== "string") {
      return new CompanyValidationError("退職日が不正です", "personnel_action_invalid", {
        cause: endsOn,
      })
    }

    context.closePeriod("employment", employment, endsOn)

    for (const status of context.schedule.statuses) {
      if (
        status.employmentPeriodId === employment.employmentId &&
        (status.endsOn === null || status.endsOn > endsOn)
      ) {
        context.closePeriod("status", status, endsOn)
      }
    }

    for (const assignment of context.schedule.assignments) {
      if (
        assignment.employmentPeriodId === employment.employmentId &&
        (assignment.endsOn === null || assignment.endsOn > endsOn)
      ) {
        context.closePeriod("assignment", assignment, endsOn)
      }
    }

    for (const responsibility of context.schedule.responsibilities) {
      if (
        responsibility.employeeId === context.command.employeeId &&
        responsibility.employmentId === employment.employmentId &&
        (responsibility.endsOn === null || responsibility.endsOn > endsOn)
      ) {
        context.closePeriod("responsibility", responsibility, endsOn)
      }
    }

    this.endDependentManagerPeriods(context, employment, endsOn)

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.retirementOn,
      status: "retired",
    }).detail
  }

  private endDependentManagerPeriods(
    context: PersonnelTimelineValue,
    employment: LifecycleSchedule["employments"][number],
    startsOn: string,
  ): void {
    for (const schedule of context.organizationSchedules) {
      for (const assignment of schedule.assignments) {
        if (
          assignment.isVoid ||
          assignment.employeeId === context.command.employeeId ||
          assignment.managerEmployeeId !== context.command.employeeId
        ) {
          continue
        }

        const periods = this.withoutManagerDuring(assignment, {
          startsOn,
          endsOn: employment.endsOn,
        })

        for (const entry of periods.entries()) {
          const index = entry[0]
          const period = entry[1]
          const after = context.revisedPeriod(assignment, period)

          if (index === 0) {
            context.recordMutation({
              periodType: "assignment",
              before: assignment,
              after,
            })

            continue
          }

          context.recordMutation({
            periodType: "assignment",
            before: null,
            after: {
              ...after,
              periodId: context.newPeriodId("assignment"),
              revision: 1,
            },
          })
        }
      }
    }
  }

  /** 所属を維持したまま、指定した雇用の空白に限って上長の指定を外す。 */
  private withoutManagerDuring(
    assignment: LifecycleSchedule["assignments"][number],
    gap: Readonly<{ startsOn: string; endsOn: string | null }>,
  ): ReadonlyArray<LifecycleSchedule["assignments"][number]> {
    const startsOn = assignment.startsOn > gap.startsOn ? assignment.startsOn : gap.startsOn

    const endsOn =
      gap.endsOn === null || (assignment.endsOn !== null && assignment.endsOn < gap.endsOn)
        ? assignment.endsOn
        : gap.endsOn

    if (endsOn !== null && startsOn >= endsOn) {
      return []
    }

    return [
      ...(assignment.startsOn < startsOn ? [{ ...assignment, endsOn: startsOn }] : []),
      { ...assignment, startsOn, endsOn, managerEmployeeId: null },
      ...(endsOn !== null && (assignment.endsOn === null || endsOn < assignment.endsOn)
        ? [{ ...assignment, startsOn: endsOn }]
        : []),
    ]
  }

  private projectInitialState(
    context: PersonnelTimelineValue,
    input: Extract<PersonnelActionInput, { kind: "initial_state" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    let snapshot: { code: string; name: string } | null = null

    if (input.initialStatus !== "retired") {
      if (input.employmentType === null) {
        return this.transitionError("有効な初期雇用の区分が必要です")
      }

      const employment = context.addEmployment(input.eventOn)

      context.addStatus(employment, input.initialStatus, input.eventOn)

      if (input.departmentCode !== null) {
        const departmentReference = context.department(input.departmentCode, false)

        if (departmentReference instanceof CompanyOperationError) {
          return departmentReference
        }

        const managerId = context.employeeId(input.managerEmployeeCode)

        if (managerId instanceof CompanyOperationError) {
          return managerId
        }

        context.addAssignment({
          employment,
          startsOn: input.eventOn,
          endsOn: employment.endsOn,
          departmentCode: input.departmentCode,
          organizationUnitId: departmentReference.organizationUnitId,
          assignmentType: "primary",
          positionTitle: input.positionTitle,
          managerEmployeeId: managerId,
        })

        snapshot = { code: departmentReference.code, name: departmentReference.officialName }
      }
    }

    return PersonnelActionSummaryValue.restore({
      kind: input.kind,
      eventOn: input.eventOn,
      department: snapshot,
      positionTitle: input.positionTitle,
      managerEmployeeCode: input.managerEmployeeCode,
      status: input.initialStatus,
    }).detail
  }

  private projectNonCorrection(
    context: PersonnelTimelineValue,
    input: Exclude<PersonnelActionInput, { kind: "corrected" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    switch (input.kind) {
      case "hire":
      case "rehire":
        return this.projectHireOrRehire(context, input)
      case "primary_assignment_started":
      case "transferred":
      case "concurrent_assignment_started":
        return this.projectAssignmentStart(context, input)
      case "assignment_ended":
        return this.projectAssignmentEnd(context, input)
      case "position_changed":
      case "manager_changed":
        return this.projectAssignmentAttributeChange(context, input)
      case "department_responsibility_started":
      case "department_responsibility_ended":
        return this.projectResponsibility(context, input)
      case "leave_started":
      case "returned":
        return this.projectStatusChange(context, input)
      case "retired":
        return this.projectRetirement(context, input)
      case "initial_state":
        return this.projectInitialState(context, input)
    }
  }

  project(props: Props): PersonnelActionProjection | CompanyOperationError {
    const parsed = PersonnelActionInputValue.create(props.command.input)

    if (parsed instanceof CompanyValidationError) {
      return new CompanyValidationError("人事発令の入力が不正です", "personnel_action_invalid")
    }

    const context = new PersonnelTimelineValue({
      ...props,
      command: { ...props.command, input: parsed.action },
    })

    let summary: PersonnelActionSummary | CompanyOperationError
    let restorationMutationCount = 0

    if (parsed.action.kind === "corrected") {
      const correctionError = context.reverseCorrectionMutations()

      if (correctionError !== undefined) {
        return correctionError
      }

      restorationMutationCount = context.mutations.length

      const replacementSummary = this.projectNonCorrection(context, parsed.action.replacementAction)

      if (replacementSummary instanceof CompanyOperationError) {
        return replacementSummary
      }

      summary = PersonnelActionSummaryValue.restore({
        kind: "corrected",
        eventOn: parsed.action.eventOn,
        correctsActionId: parsed.action.correctsActionId,
        replacementKind: parsed.action.replacementAction.kind,
        replacementEventOn: replacementSummary.eventOn,
      }).detail
    } else {
      summary = this.projectNonCorrection(context, parsed.action)
    }

    if (summary instanceof CompanyOperationError) {
      return summary
    }

    const validationError = new OrganizationLifecycleValue({
      schedules: context.organizationWithTarget(),
      departments: props.departments,
    }).error

    if (validationError !== null) {
      return validationError
    }

    const effectiveInput = parsed.effective

    return {
      newEmploymentType: "employmentType" in effectiveInput ? effectiveInput.employmentType : null,
      schedule: context.schedule,
      mutations: context.mutations,
      restorationMutationCount,
      summary,
      affectsOrganization: context.mutations.some(
        (mutation) =>
          mutation.periodType === "assignment" || mutation.periodType === "responsibility",
      ),
    }
  }
}
