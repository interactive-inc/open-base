import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { PersonnelActionRequestWorkflowAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-workflow.adapter"
import type { AuthorizePersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/authorize-personnel-action-request.adapter"
import type { FindCompletedPersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-personnel-action-request.adapter"
import type { ReadPersonnelActionParticipantsAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/read-personnel-action-participants.adapter"
import type { ValidatePersonnelActionRevisionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/validate-personnel-action-revision.adapter"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  ValidationError,
} from "@open-base/core/lib/errors"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { CreateCompanySystemAuditEventService } from "@open-base/core/company/personnel/domain/services/create-company-system-audit-event.service"

type PositionReference = {
  organizationId: string
  organizationRevision: number
  resourceId: string
  resourceRevision: number
  code: string
  effectiveOn: string
}

type PersonnelChange =
  | {
      kind: "hire"
      employmentType: "FULL_TIME" | "PART_TIME"
      employeeCode: string
      employeeName: string
      eventOn: CalendarDate
      departmentCode?: string | null
      positionReference?: PositionReference
      positionTitle?: string | null
      managerEmployeeCode?: string | null
    }
  | {
      kind: "rehire"
      employmentType: "FULL_TIME" | "PART_TIME"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode?: string | null
      positionReference?: PositionReference
      positionTitle?: string | null
      managerEmployeeCode?: string | null
    }
  | {
      kind: "primary_assignment_started"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
      positionTitle: string | null
      managerEmployeeCode: string | null
      positionReference?: PositionReference
    }
  | {
      kind: "transferred"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
      positionTitle: string | null
      managerEmployeeCode: string | null
      positionReference?: PositionReference
    }
  | {
      kind: "concurrent_assignment_started"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
      positionTitle: string | null
      managerEmployeeCode: string | null
      positionReference?: PositionReference
    }
  | {
      kind: "assignment_ended"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
      assignmentType: "primary" | "concurrent"
    }
  | {
      kind: "position_changed"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
      assignmentType: "primary" | "concurrent"
      positionTitle: string
      changeType: "promotion" | "demotion" | "lateral" | "other"
      positionReference?: PositionReference
    }
  | {
      kind: "manager_changed"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
      assignmentType: "primary" | "concurrent"
      managerEmployeeCode: string | null
    }
  | {
      kind: "department_responsibility_started"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
    }
  | {
      kind: "department_responsibility_ended"
      employeeCode: string
      eventOn: CalendarDate
      departmentCode: string
    }
  | { kind: "leave_started"; employeeCode: string; eventOn: CalendarDate }
  | { kind: "returned"; employeeCode: string; eventOn: CalendarDate }
  | { kind: "retired"; employeeCode: string; retirementOn: CalendarDate }

type Execution = {
  session: CompanySessionValue
  auditContext: SystemRequestAudit
  idempotencyKey: string
  baseCompanyRevision?: number
  baseEmployeeRevision: number
  baseOrganizationRevision: number | null
  createdAt: Date
}

type Props = Readonly<
  Execution & {
    action:
      | PersonnelChange
      | {
          kind: "corrected"
          eventOn: CalendarDate
          correctsActionId: string
          reason: string
          replacementAction: PersonnelChange
        }
      | {
          kind: "initial_state"
          employmentType: "FULL_TIME" | "PART_TIME" | null
          employeeCode: string
          eventOn: CalendarDate
          initialStatus: "retired" | "active" | "leave"
          departmentCode: string | null
          positionTitle: string | null
          managerEmployeeCode: string | null
          positionReference?: PositionReference
        }
  }
>

type Deps = Readonly<{
  participants: ReadPersonnelActionParticipantsAdapter
  completedRequest: FindCompletedPersonnelActionRequestAdapter
  authority: AuthorizePersonnelActionRequestAdapter
  revision: ValidatePersonnelActionRevisionAdapter
  workflow: PersonnelActionRequestWorkflowAdapter
}>

type CreatedPersonnelActionRequest = Readonly<{
  id: string
  applicationId: number
  targetEmployeeId: EmployeeId | null
  targetEmployeeCode: string
  kind: string
  status: "pending" | "approved" | "rejected" | "withdrawn"
  currentStep: string | null
  createdAt: string
  replayed: boolean
}>

type RequestableAction = Exclude<PersonnelActionInputValue["action"], { kind: "initial_state" }>

/** 会社の人事変更の申請と、それを判断するSystemの手続きを、同じD1 batchで開始する。 */
export class CreatePersonnelActionRequest {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<CreatedPersonnelActionRequest | ApplicationError> {
    const action = this.validate(props)

    if (action instanceof ApplicationError) {
      return action
    }

    const employeeCode =
      action.kind === "corrected" ? action.replacementAction.employeeCode : action.employeeCode

    const participants = await this.deps.participants.execute({
      accountId: props.session.accountId,
      requesterId: props.session.employeeId,
      targetCode: employeeCode,
    })

    if (participants instanceof ApplicationError) {
      return participants
    }

    const completed = await this.findCompleted(
      props,
      action,
      employeeCode,
      participants.requester.id,
    )

    if (completed !== null) {
      return completed
    }

    if (action.kind !== "hire" && participants.target === null) {
      return new ConflictError("対象従業員が見つかりません", "employee_unavailable")
    }

    if (action.kind === "hire" && participants.target !== null) {
      return new ConflictError("従業員コードはすでに使用されています", "idempotency_conflict")
    }

    const targetId = participants.target?.id ?? null
    const targetDepartmentCode = "departmentCode" in action ? (action.departmentCode ?? null) : null

    const authority = await this.deps.authority.execute({
      session: props.session,
      requesterId: participants.requester.id,
      requesterCode: participants.requester.employeeCode,
      targetId,
      targetDepartmentCode,
    })

    if (authority instanceof ApplicationError) {
      return authority
    }

    const revision = await this.deps.revision.execute({
      targetId,
      employeeRevision: props.baseEmployeeRevision,
      organizationRevision: props.baseOrganizationRevision,
    })

    if (revision instanceof ApplicationError) {
      return revision
    }

    const procedure = await this.deps.workflow.readProcedure()

    if (procedure instanceof ApplicationError) {
      return procedure
    }

    const task = await this.deps.workflow.resolveFirstTask({
      policy: procedure.policy,
      payload: action,
      applicant: {
        employeeId: participants.requester.id,
        employeeCode: participants.requester.employeeCode,
        employmentStatus: participants.requester.employment?.status ?? null,
        organizationUnitId: participants.requester.primaryAssignment?.organizationUnitId ?? null,
        organizationUnitCode:
          participants.requester.primaryAssignment?.organizationUnitCode ?? null,
        organizationUnitName:
          participants.requester.primaryAssignment?.organizationUnitName ?? null,
        positionTitle: participants.requester.primaryAssignment?.positionTitle ?? null,
      },
      activatedAt: props.createdAt,
      authoritySubjectEmployeeId: targetId,
      targetDepartmentCode,
      excludedEmployeeIds: new Set(
        targetId === null ? [participants.requester.id] : [participants.requester.id, targetId],
      ),
    })

    if (task instanceof ApplicationError) {
      return task
    }

    const payload = CanonicalSystemJsonValue.create(action)

    if (payload instanceof Error) {
      return new UnexpectedError("人事変更申請を正規化できません", { cause: payload })
    }

    const fingerprint = await new FingerprintPersonnelActionService().fingerprint(
      targetId ?? `prospective:${employeeCode}`,
      action,
      props.baseCompanyRevision,
    )

    const audit = this.createAudit(
      props,
      action,
      participants.accountId,
      participants.requester.id,
      targetId,
    )

    if (audit instanceof Error) {
      return new UnexpectedError("人事変更申請の監査記録を作成できません", { cause: audit })
    }

    const started = await this.deps.workflow.start({
      procedure: { key: procedure.key, revision: procedure.revision },
      body: action,
      accountId: participants.accountId,
      createdAt: props.createdAt,
      firstTask: task.task,
      request: {
        id: props.idempotencyKey,
        systemProposalSeriesId: props.idempotencyKey,
        targetEmployeeId: targetId,
        subjectSnapshotJson:
          action.kind === "hire"
            ? JSON.stringify({
                employeeCode: action.employeeCode,
                employeeName: action.employeeName,
              })
            : null,
        targetDepartmentCode,
        kind: action.kind,
        payloadJson: payload.toString(),
        payloadFingerprint: fingerprint,
        requestedByEmployeeId: participants.requester.id,
        baseEmployeeRevision: props.baseEmployeeRevision,
        baseOrganizationRevision: props.baseOrganizationRevision,
        baseCompanyRevision: props.baseCompanyRevision ?? null,
        createdAt: Math.floor(props.createdAt.getTime() / 1_000),
      },
      authorityGuards: task.guards,
      audit,
    })

    if (started instanceof Error) {
      const completedAfterRace = await this.findCompleted(
        props,
        action,
        employeeCode,
        participants.requester.id,
      )

      if (completedAfterRace !== null) {
        return completedAfterRace
      }

      return started instanceof ConflictError || isAbortedByGuard(started)
        ? new ConflictError(
            "会社上の判断資格が変わったため申請を作成できません",
            "authority_changed",
          )
        : new UnexpectedError("人事変更申請を作成できません", { cause: started })
    }

    return {
      id: props.idempotencyKey,
      applicationId: started,
      targetEmployeeId: targetId,
      targetEmployeeCode: employeeCode,
      kind: action.kind,
      status: "pending",
      currentStep: task.key,
      createdAt: props.createdAt.toISOString(),
      replayed: false,
    }
  }

  /** 申請する権限と、照会の前に分かる入力の誤りを確かめる。 */
  private validate(props: Props): RequestableAction | ApplicationError {
    if (!props.session.hasPermission("employee:lifecycle:request")) {
      return new ForbiddenError("人事変更を申請する権限がありません", "forbidden")
    }

    if (
      props.baseCompanyRevision !== undefined &&
      (!Number.isSafeInteger(props.baseCompanyRevision) || props.baseCompanyRevision < 0)
    ) {
      return new ValidationError("確認した会社版が不正です", "personnel_action_invalid")
    }

    const positionReference = new PersonnelActionInputValue({
      action: props.action,
    }).positionReferenceError(props.baseCompanyRevision)

    if (positionReference !== null) {
      return new ValidationError(positionReference.message, "personnel_action_invalid")
    }

    if (props.action.kind === "initial_state") {
      return new ValidationError(
        "この人事変更は専用の登録経路を使用してください",
        "personnel_action_invalid",
      )
    }

    if (!Number.isFinite(props.createdAt.getTime())) {
      return new ValidationError("申請日時が不正です", "personnel_action_invalid")
    }

    return props.action
  }

  private async findCompleted(
    props: Props,
    action: RequestableAction,
    employeeCode: string,
    requesterId: EmployeeId,
  ): Promise<CreatedPersonnelActionRequest | ApplicationError | null> {
    const completed = await this.deps.completedRequest.execute({
      session: props.session,
      idempotencyKey: props.idempotencyKey,
      action,
      requesterId,
      employeeCode,
      baseCompanyRevision: props.baseCompanyRevision,
      baseEmployeeRevision: props.baseEmployeeRevision,
      baseOrganizationRevision: props.baseOrganizationRevision,
    })

    return completed === null || completed instanceof ApplicationError
      ? completed
      : { ...completed, replayed: true }
  }

  private createAudit(
    props: Props,
    action: RequestableAction,
    accountId: AccountIdValue["value"],
    requesterId: EmployeeId,
    targetId: EmployeeId | null,
  ) {
    return new CreateCompanySystemAuditEventService().create({
      eventId: this.c.var.uuid(),
      actorAccountId: String(accountId),
      actorEmployeeId: requesterId,
      action: "employee.lifecycle.requested",
      targetType: "employee",
      targetId: targetId === null ? null : String(targetId),
      outcome: "succeeded",
      reasonCode: null,
      authorization: { permission: "employee:lifecycle:request" },
      before: null,
      after: null,
      metadata: {
        actionKind: action.kind,
        effectiveOn: action.kind === "retired" ? action.retirementOn : action.eventOn,
      },
      occurredAt: props.createdAt,
      requestAudit: props.auditContext,
    })
  }
}
