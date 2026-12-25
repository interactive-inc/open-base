import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import type { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import { LedgerRecordValue } from "@open-base/core/company/personnel/domain/values/ledger-record.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/values/personnel-action-projection.value"
import { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"
import type { PersonnelReferencesValue } from "@open-base/core/company/personnel/domain/values/personnel-references.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Action = PersonnelActionInputValue["effective"]

type ActionOf<Kind extends Action["kind"]> = Extract<Action, { kind: Kind }>

type Props = Readonly<{
  actionId: string
  input: PersonnelActionInputValue
  /** 訂正する発令。訂正の訂正では、最初の発令までの全て。訂正でなければ空。 */
  correctedActionIds: ReadonlyArray<string>
  history: EmployeeHistoryEntity
  references: PersonnelReferencesValue
}>

/** 一つの発令を当てるときの、当てる前の履歴と参照先。 */
type Step<Input extends Action> = Omit<Props, "input" | "correctedActionIds"> &
  Readonly<{ action: Input }>

type Applied = Readonly<{
  history: EmployeeHistoryEntity
  summary: unknown
}>

/**
 * 人事発令を今の履歴に当て、次の履歴と要約を求める。
 *
 * 発令の種類ごとに決めるのは、どの記録のどの期間を書き換えるかだけにする。参照先の期間、重なり、指揮命令の輪は、
 * 台帳に書く前の確かめがどの入口でも同じように見る。
 */
export class ProjectPersonnelActionService {
  project(props: Props): PersonnelActionProjection | CompanyOperationError {
    const correction = props.input.action.kind === "corrected" ? props.input.action : null

    const restored = props.history.undo(props.correctedActionIds)

    if (restored instanceof CompanyOperationError) {
      return restored
    }

    const applied = this.apply(props.input.effective, { ...props, history: restored })

    if (applied instanceof CompanyOperationError) {
      return applied
    }

    const summary = PersonnelActionSummaryValue.restore(applied.summary).detail

    return {
      before: props.history,
      after: applied.history.releasedSince([props.history, restored]),
      summary:
        correction === null
          ? summary
          : PersonnelActionSummaryValue.restore({
              kind: "corrected",
              eventOn: correction.eventOn,
              correctsActionId: correction.correctsActionId,
              replacementKind: correction.replacementAction.kind,
              replacementEventOn: summary.eventOn,
            }).detail,
    }
  }

  private apply(
    action: Action,
    step: Omit<Step<Action>, "action">,
  ): Applied | CompanyOperationError {
    switch (action.kind) {
      case "hire":
      case "rehire":
        return this.hire({ ...step, action })
      case "initial_state":
        return this.initialize({ ...step, action })
      case "primary_assignment_started":
      case "transferred":
      case "concurrent_assignment_started":
        return this.startAssignment({ ...step, action })
      case "assignment_ended":
        return this.endAssignment({ ...step, action })
      case "position_changed":
        return this.changePosition({ ...step, action })
      case "manager_changed":
        return this.changeManager({ ...step, action })
      case "department_responsibility_started":
        return this.startResponsibility({ ...step, action })
      case "department_responsibility_ended":
        return this.endResponsibility({ ...step, action })
      case "leave_started":
      case "returned":
        return this.changeStatus({ ...step, action })
      case "retired":
        return this.retire({ ...step, action })
    }
  }

  private hire(step: Step<ActionOf<"hire" | "rehire">>): Applied | CompanyOperationError {
    const opened = this.openEmployment({
      ...step,
      status: "ACTIVE",
      employmentType: step.action.employmentType,
      departmentCode: step.action.departmentCode ?? null,
      positionTitle: step.action.positionTitle ?? null,
      managerEmployeeCode: step.action.managerEmployeeCode ?? null,
    })

    return opened instanceof CompanyOperationError
      ? opened
      : {
          history: opened.history,
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: opened.department,
            positionTitle: step.action.positionTitle ?? null,
            managerEmployeeCode: step.action.managerEmployeeCode ?? null,
            status: "active",
            employmentType: step.action.employmentType,
          },
        }
  }

  private initialize(step: Step<ActionOf<"initial_state">>): Applied | CompanyOperationError {
    if (step.action.initialStatus !== "retired" && step.action.employmentType === null) {
      return this.transitionError("有効な初期雇用の区分が必要です")
    }

    const opened =
      step.action.initialStatus === "retired"
        ? { history: step.history, department: null }
        : this.openEmployment({
            ...step,
            status: step.action.initialStatus === "leave" ? "ON_LEAVE" : "ACTIVE",
            employmentType: step.action.employmentType,
            departmentCode: step.action.departmentCode,
            positionTitle: step.action.positionTitle,
            managerEmployeeCode: step.action.managerEmployeeCode,
            allowsLastDay: true,
          })

    return opened instanceof CompanyOperationError
      ? opened
      : {
          history: opened.history,
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: opened.department,
            positionTitle: step.action.positionTitle,
            managerEmployeeCode: step.action.managerEmployeeCode,
            status: step.action.initialStatus,
          },
        }
  }

  /** 雇用を始め、部署の指定があれば主務も始める。 */
  private openEmployment(
    props: Step<ActionOf<"hire" | "rehire" | "initial_state">> &
      Readonly<{
        status: "ACTIVE" | "ON_LEAVE"
        employmentType: string | null
        departmentCode: string | null
        positionTitle: string | null
        managerEmployeeCode: string | null
        allowsLastDay?: boolean
      }>,
  ) {
    const employment = this.record("employment", props.actionId)

    const hired = props.history.hire({
      record: employment,
      startsOn: props.action.eventOn,
      attributes: { employmentType: props.employmentType, status: props.status },
    })

    if (hired instanceof CompanyOperationError || props.departmentCode === null) {
      return hired instanceof CompanyOperationError ? hired : { history: hired, department: null }
    }

    return this.openAssignment({
      ...props,
      history: hired,
      startsOn: props.action.eventOn,
      endsOn: null,
      employmentId: employment.id,
      departmentCode: props.departmentCode,
      assignmentType: "primary",
    })
  }

  private startAssignment(
    step: Step<
      ActionOf<"primary_assignment_started" | "transferred" | "concurrent_assignment_started">
    >,
  ): Applied | CompanyOperationError {
    const employment = step.history.employmentOn(step.action.eventOn)

    if (employment === null) {
      return this.transitionError("対象日に有効な雇用期間がありません")
    }

    const assignmentType =
      step.action.kind === "concurrent_assignment_started" ? "concurrent" : "primary"

    const previous =
      step.action.kind === "transferred"
        ? step.history.assignmentOn(step.action.eventOn, "primary")
        : null

    if (step.action.kind === "transferred" && previous === null) {
      return this.transitionError("異動元の主所属がありません")
    }

    const span = {
      startsOn: step.action.eventOn,
      endsOn: previous?.period.endsOn ?? employment.endsOn,
    }

    const opened = this.openAssignment({
      ...step,
      ...span,
      history: previous === null ? step.history : step.history.with(previous.record.cut(span)),
      employmentId: employment.record.id,
      departmentCode: step.action.departmentCode,
      assignmentType,
      positionTitle: step.action.positionTitle,
      managerEmployeeCode: step.action.managerEmployeeCode,
    })

    return opened instanceof CompanyOperationError
      ? opened
      : {
          history: opened.history,
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: opened.department,
            assignmentType,
            positionTitle: step.action.positionTitle,
            managerEmployeeCode: step.action.managerEmployeeCode,
          },
        }
  }

  /** 部署への所属と、その部署での上長を始める。 */
  private openAssignment(
    props: Omit<Step<Action>, "action"> &
      Readonly<{
        startsOn: CalendarDate
        endsOn: CalendarDate | null
        employmentId: string
        departmentCode: string
        assignmentType: "primary" | "concurrent"
        positionTitle: string | null
        managerEmployeeCode: string | null
        allowsLastDay?: boolean
      }>,
  ) {
    const department = props.references.findDepartment({
      code: props.departmentCode,
      on: props.startsOn,
      allowsLastDay: props.allowsLastDay,
    })

    const managerEmployeeId = props.references.findEmployeeId(props.managerEmployeeCode)

    if (department instanceof CompanyOperationError) {
      return department
    }

    if (managerEmployeeId instanceof CompanyOperationError) {
      return managerEmployeeId
    }

    const assignment = this.record("assignment", props.actionId)

    const assigned = props.history.assign({
      ...props,
      record: assignment,
      organizationUnitId: department.organizationUnitId,
    })

    return assigned instanceof CompanyOperationError
      ? assigned
      : {
          history: assigned.report({
            ...props,
            assignment,
            organizationUnitId: department.organizationUnitId,
            managerEmployeeId,
          }),
          department: { code: department.code, name: department.officialName },
        }
  }

  private endAssignment(step: Step<ActionOf<"assignment_ended">>): Applied | CompanyOperationError {
    const found = this.findAssignment(step)

    return found instanceof CompanyOperationError
      ? found
      : {
          history: step.history.with(
            found.record.cut({ startsOn: step.action.eventOn, endsOn: found.period.endsOn }),
          ),
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: found.department,
            assignmentType: step.action.assignmentType,
          },
        }
  }

  private changePosition(
    step: Step<ActionOf<"position_changed">>,
  ): Applied | CompanyOperationError {
    const found = this.findAssignment(step)

    return found instanceof CompanyOperationError
      ? found
      : {
          history: step.history.with(
            found.record.write({
              startsOn: step.action.eventOn,
              endsOn: found.period.endsOn,
              attributes: { ...found.period.attributes, positionTitle: step.action.positionTitle },
            }),
          ),
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: found.department,
            assignmentType: step.action.assignmentType,
            previousPositionTitle: found.period.attributes.positionTitle ?? null,
            positionTitle: step.action.positionTitle,
            changeType: step.action.changeType,
          },
        }
  }

  private changeManager(step: Step<ActionOf<"manager_changed">>): Applied | CompanyOperationError {
    const found = this.findAssignment(step)

    if (found instanceof CompanyOperationError) {
      return found
    }

    const managerEmployeeId = step.references.findEmployeeId(step.action.managerEmployeeCode)

    return managerEmployeeId instanceof CompanyOperationError
      ? managerEmployeeId
      : {
          history: step.history.report({
            assignment: found.record,
            startsOn: step.action.eventOn,
            endsOn: found.period.endsOn,
            organizationUnitId: found.organizationUnitId,
            managerEmployeeId,
          }),
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: found.department,
            assignmentType: step.action.assignmentType,
            previousManagerEmployeeCode: step.references.codeOf(
              step.history.managerOn(step.action.eventOn, found.record),
            ),
            managerEmployeeCode: step.action.managerEmployeeCode,
          },
        }
  }

  private findAssignment(
    step: Step<ActionOf<"assignment_ended" | "position_changed" | "manager_changed">>,
  ) {
    const department = step.references.findDepartment({
      code: step.action.departmentCode,
      on: step.action.eventOn,
      allowsLastDay: true,
    })

    if (department instanceof CompanyOperationError) {
      return department
    }

    const found = step.history.assignmentOn(
      step.action.eventOn,
      step.action.assignmentType,
      department.organizationUnitId,
    )

    return found === null
      ? this.transitionError("対象日に有効な所属期間がありません")
      : {
          ...found,
          organizationUnitId: department.organizationUnitId,
          department: { code: department.code, name: department.officialName },
        }
  }

  private changeStatus(
    step: Step<ActionOf<"leave_started" | "returned">>,
  ): Applied | CompanyOperationError {
    const employment = step.history.employmentOn(step.action.eventOn)

    if (employment === null) {
      return this.transitionError("対象日に有効な雇用期間がありません")
    }

    const isLeaving = step.action.kind === "leave_started"

    if ((employment.period.attributes.status === "ON_LEAVE") === isLeaving) {
      return this.transitionError("現在の状態からこの発令へ遷移できません")
    }

    return {
      history: step.history.with(
        employment.record.write({
          startsOn: step.action.eventOn,
          endsOn: employment.period.endsOn,
          attributes: {
            ...employment.period.attributes,
            status: isLeaving ? "ON_LEAVE" : "ACTIVE",
          },
        }),
      ),
      summary: {
        kind: step.action.kind,
        eventOn: step.action.eventOn,
        status: isLeaving ? "leave" : "active",
      },
    }
  }

  private startResponsibility(
    step: Step<ActionOf<"department_responsibility_started">>,
  ): Applied | CompanyOperationError {
    const department = step.references.findDepartment({
      code: step.action.departmentCode,
      on: step.action.eventOn,
    })

    if (department instanceof CompanyOperationError) {
      return department
    }

    const employment = step.history.employmentOn(step.action.eventOn)

    if (employment === null) {
      return this.transitionError("対象日に有効な雇用期間がありません")
    }

    const span = { startsOn: step.action.eventOn, endsOn: employment.endsOn }

    const responsibility = this.openDefinition(step, {
      ...span,
      type: "responsibility",
      unitId: department.organizationUnitId,
      attributes: { code: "MANAGER", officialName: "MANAGER" },
    })

    if (responsibility instanceof CompanyOperationError) {
      return responsibility
    }

    const scope = this.openDefinition(step, {
      ...span,
      type: "authority-scope",
      unitId: department.organizationUnitId,
      attributes: { scopeType: "organization-unit", scopeId: department.organizationUnitId },
    })

    if (scope instanceof CompanyOperationError) {
      return scope
    }

    const assumed = step.history.with(...responsibility.created, ...scope.created).assume({
      ...span,
      record: this.record("responsibility-assignment", step.actionId),
      organizationUnitId: department.organizationUnitId,
      responsibilityId: responsibility.id,
      authorityScopeId: scope.id,
    })

    return assumed instanceof CompanyOperationError
      ? assumed
      : {
          history: assumed,
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: { code: department.code, name: department.officialName },
          },
        }
  }

  /** 責任の割当が指す定義。まだ無ければ、この発令で作る。 */
  private openDefinition(
    step: Step<Action>,
    props: Readonly<{
      type: "responsibility" | "authority-scope"
      unitId: string
      startsOn: CalendarDate
      endsOn: CalendarDate | null
      attributes: Readonly<Record<string, string>>
    }>,
  ) {
    const saved = step.references.managerDefinitions(props.type, props.unitId)[0]

    if (saved === undefined) {
      const record = this.record(props.type, step.actionId).write({
        startsOn: props.startsOn,
        endsOn: null,
        attributes: props.attributes,
      })

      return { id: record.id, created: [record] }
    }

    return saved.state === "active" &&
      new HalfOpenPeriod({ startsOn: saved.effectiveFrom, endsOn: saved.effectiveTo }).contains(
        props,
      )
      ? { id: saved.id, created: [] }
      : new CompanyConflictError(
          "責務定義の有効期間を確認してください",
          "responsibility_definition_unavailable",
        )
  }

  private endResponsibility(
    step: Step<ActionOf<"department_responsibility_ended">>,
  ): Applied | CompanyOperationError {
    const department = step.references.findDepartment({
      code: step.action.departmentCode,
      on: step.action.eventOn,
      allowsLastDay: true,
    })

    if (department instanceof CompanyOperationError) {
      return department
    }

    const found = step.history.responsibilityOn(step.action.eventOn, {
      responsibilityIds: step.references
        .managerDefinitions("responsibility", department.organizationUnitId)
        .map((definition) => definition.id),
      authorityScopeIds: step.references
        .managerDefinitions("authority-scope", department.organizationUnitId)
        .map((definition) => definition.id),
    })

    return found === null
      ? this.transitionError("対象日に有効な部署責任期間がありません")
      : {
          history: step.history.with(
            found.record.cut({ startsOn: step.action.eventOn, endsOn: found.period.endsOn }),
          ),
          summary: {
            kind: step.action.kind,
            eventOn: step.action.eventOn,
            department: { code: department.code, name: department.officialName },
          },
        }
  }

  private retire(step: Step<ActionOf<"retired">>): Applied | CompanyOperationError {
    const employment = step.history.employmentOn(step.action.retirementOn)

    if (employment === null) {
      return this.transitionError("対象日に有効な雇用期間がありません")
    }

    const retirementDate = CalendarDateValue.create(step.action.retirementOn)
    const startsOn = retirementDate instanceof Error ? retirementDate : retirementDate.next()

    return startsOn instanceof Error
      ? new CompanyValidationError("退職日が不正です", "personnel_action_invalid", {
          cause: startsOn,
        })
      : {
          history: step.history.terminate(employment.record, {
            startsOn,
            endsOn: employment.endsOn,
          }),
          summary: {
            kind: step.action.kind,
            eventOn: step.action.retirementOn,
            status: "retired",
          },
        }
  }

  /** この発令が作る記録。同じ発令からは同じ識別子になる。 */
  private record(type: LedgerRecordValue["type"], actionId: string): LedgerRecordValue {
    return new LedgerRecordValue({
      type,
      id: CompanyIdValue.derive(type, actionId),
      versions: [],
      periods: [],
    })
  }

  private transitionError(message: string): CompanyConflictError {
    return new CompanyConflictError(message, "personnel_action_invalid_transition")
  }
}
