import { type EmploymentType } from "@open-base/core/company/employment/lib/employment-type"
import {
  type LifecycleSchedule,
  type LifecycleVersionMutation,
  type OrgResponsibilityPeriod,
  type EmploymentPeriod,
} from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import {
  type PersonnelActionSummary,
  personnelActionSummarySchema,
} from "@open-base/core/company/personnel/lib/personnel-action-summary"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import {
  PersonnelTimeline,
  type ProjectPersonnelActionProps,
} from "@open-base/core/company/personnel/lib/personnel-timeline"
import {
  type PersonnelActionInput,
  personnelActionInputSchema,
} from "@open-base/core/company/personnel/lib/lifecycle-types"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { splitAssignmentManagerPeriod } from "@open-base/core/company/organization/lib/assignment-manager-period"
import { validateLifecycleSchedules } from "@open-base/core/company/organization/lib/lifecycle-schedules"

export type PersonnelActionProjection = {
  newEmploymentType: EmploymentType | null
  schedule: LifecycleSchedule
  mutations: ReadonlyArray<LifecycleVersionMutation>
  restorationMutationCount: number
  summary: PersonnelActionSummary
  affectsOrganization: boolean
}

export class ProjectPersonnelActionService {
  private transitionError(message: string): CompanyOperationError {
    return new CompanyConflictError(message, "personnel_action_invalid_transition")
  }

  private projectHireOrRehire(
    context: PersonnelTimeline,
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

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      department: snapshot,
      positionTitle: input.positionTitle ?? null,
      managerEmployeeCode: input.managerEmployeeCode ?? null,
      status: "active",
      employmentType: input.employmentType,
    })
  }

  private projectAssignmentStart(
    context: PersonnelTimeline,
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

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
      assignmentType,
      positionTitle: input.positionTitle,
      managerEmployeeCode: input.managerEmployeeCode,
    })
  }

  private projectAssignmentEnd(
    context: PersonnelTimeline,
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

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
      assignmentType: input.assignmentType,
    })
  }

  private projectAssignmentAttributeChange(
    context: PersonnelTimeline,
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
      return personnelActionSummarySchema.parse({
        kind: input.kind,
        eventOn: input.eventOn,
        department: { code: departmentReference.code, name: departmentReference.officialName },
        assignmentType: input.assignmentType,
        previousPositionTitle: current.positionTitle,
        positionTitle: input.positionTitle,
        changeType: input.changeType,
      })
    }

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
      assignmentType: input.assignmentType,
      previousManagerEmployeeCode: context.employeeCode(current.managerEmployeeId),
      managerEmployeeCode: input.managerEmployeeCode,
    })
  }

  private projectStatusChange(
    context: PersonnelTimeline,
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

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      status: nextStatus,
    })
  }

  private projectResponsibility(
    context: PersonnelTimeline,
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

      const period: OrgResponsibilityPeriod = {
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
          workforceResponsibilityType.parseWorkforceResponsibilityType(
            period.responsibilityType,
          ) === "MANAGER" &&
          period.organizationUnitId === departmentReference.organizationUnitId &&
          new HalfOpenPeriod(period).containsDate(input.eventOn),
      )

      if (current === undefined) {
        return this.transitionError("対象日に有効な部署責任期間がありません")
      }

      context.closePeriod("responsibility", current, input.eventOn)
    }

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      department: { code: departmentReference.code, name: departmentReference.officialName },
    })
  }

  private projectRetirement(
    context: PersonnelTimeline,
    input: Extract<PersonnelActionInput, { kind: "retired" }>,
  ): PersonnelActionSummary | CompanyOperationError {
    const employment = context.employmentAt(input.retirementOn)

    if (employment instanceof CompanyOperationError) {
      return employment
    }

    const retirementDate = CalendarDateValue.create(input.retirementOn)
    const endsOn = retirementDate instanceof Error ? retirementDate : retirementDate.next()

    if (typeof endsOn !== "string") {
      return new CompanyValidationError("退職日が不正です", "personnel_action_invalid_transition", {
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

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.retirementOn,
      status: "retired",
    })
  }

  private endDependentManagerPeriods(
    context: PersonnelTimeline,
    employment: EmploymentPeriod,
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

        const periods = splitAssignmentManagerPeriod({
          assignment,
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

  private projectInitialState(
    context: PersonnelTimeline,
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

    return personnelActionSummarySchema.parse({
      kind: input.kind,
      eventOn: input.eventOn,
      department: snapshot,
      positionTitle: input.positionTitle,
      managerEmployeeCode: input.managerEmployeeCode,
      status: input.initialStatus,
    })
  }

  private projectNonCorrection(
    context: PersonnelTimeline,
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

  project(props: ProjectPersonnelActionProps): PersonnelActionProjection | CompanyOperationError {
    const parsed = personnelActionInputSchema.safeParse(props.command.input)

    if (!parsed.success) {
      return new CompanyValidationError(
        "人事発令の入力が不正です",
        "personnel_action_invalid_transition",
      )
    }

    const context = new PersonnelTimeline({
      ...props,
      command: { ...props.command, input: parsed.data },
    })

    let summary: PersonnelActionSummary | CompanyOperationError
    let restorationMutationCount = 0

    if (parsed.data.kind === "corrected") {
      const correctionError = context.reverseCorrectionMutations()

      if (correctionError !== undefined) {
        return correctionError
      }

      restorationMutationCount = context.mutations.length

      const replacementSummary = this.projectNonCorrection(context, parsed.data.replacementAction)

      if (replacementSummary instanceof CompanyOperationError) {
        return replacementSummary
      }

      summary = personnelActionSummarySchema.parse({
        kind: "corrected",
        eventOn: parsed.data.eventOn,
        correctsActionId: parsed.data.correctsActionId,
        replacementKind: parsed.data.replacementAction.kind,
        replacementEventOn: replacementSummary.eventOn,
      })
    } else {
      summary = this.projectNonCorrection(context, parsed.data)
    }

    if (summary instanceof CompanyOperationError) {
      return summary
    }

    const validationError = validateLifecycleSchedules({
      schedules: context.organizationWithTarget(),
      departments: props.departments,
    })

    if (validationError !== undefined) {
      return validationError
    }

    const effectiveInput =
      parsed.data.kind === "corrected" ? parsed.data.replacementAction : parsed.data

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
