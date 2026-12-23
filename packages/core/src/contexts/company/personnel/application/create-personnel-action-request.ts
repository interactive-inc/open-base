import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import { ValidatePersonnelPositionReferenceService } from "@open-base/core/company/personnel/domain/services/validate-personnel-position-reference.service"
import type { PersonnelActionRequestWorkflowAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-request-workflow.adapter"
import type { AuthorizePersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/authorize-personnel-action-request.adapter"
import type { FindCompletedPersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/find-completed-personnel-action-request.adapter"
import type { ValidatePersonnelActionRevisionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/validate-personnel-action-revision.adapter"
import { createCompanySystemAuditEvent } from "@open-base/core/company/personnel/lib/create-company-system-audit-event"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  UnprocessableError,
  ValidationError,
} from "@open-base/core/lib/errors"
import type { SystemRequestAudit } from "@open-base/core/system/identity/lib/system-context"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { StartSystemProcedure } from "@open-base/core/system/workflow/interface/operations/start-system-procedure"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/procedure-key"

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

type RequestableAction = Exclude<PersonnelActionInput, { kind: "initial_state" }>

type Requester = CompanyEmployeeDirectoryEntry & { employeeCode: string }

/** 会社の人事変更の申請と、それを判断するSystemの手続きを、同じD1 batchで開始する。 */
export class CreatePersonnelActionRequest {
  private static readonly procedureKey = procedureKeySchema.parse("personnel_action_request")
  private static readonly operationKey = "company.personnel-action.apply"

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

    const participants = await this.readParticipants(props.session.employeeId, employeeCode)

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

    const procedure = await this.readProcedure()

    if (procedure instanceof ApplicationError) {
      return procedure
    }

    const task = await new ResolveCompanyProcedureTask(this.c).resolveCompanyProcedureTask({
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
      afterTaskKey: null,
      authoritySubjectEmployeeId: targetId,
      targetDepartmentCode,
      excludedEmployeeIds: new Set(
        targetId === null ? [participants.requester.id] : [participants.requester.id, targetId],
      ),
    })

    if (task instanceof Error || task === null) {
      return new UnprocessableError("適用可能な承認手順がありません", "workflow_unresolvable", {
        cause: task instanceof Error ? task : undefined,
      })
    }

    const accountId = await new RequireActiveAccount(this.c).execute({
      accountId: props.session.accountId,
    })

    if (accountId instanceof Error) {
      return new UnexpectedError("申請者のSystemアカウントを解決できません", {
        cause: accountId,
      })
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

    const audit = this.createAudit(props, action, accountId, participants.requester.id, targetId)

    if (audit instanceof Error) {
      return new UnexpectedError("人事変更申請の監査記録を作成できません", { cause: audit })
    }

    const writer = this.deps.workflow.createWriter({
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

    const started = await new StartSystemProcedure(this.c, { writer }).execute({
      seriesId: props.idempotencyKey,
      version: 1,
      procedureKey: procedure.key,
      procedureRevision: procedure.revision,
      body: action,
      createdByAccountId: accountId,
      supersedesProposalId: null,
      createdAt: props.createdAt,
      firstTask: task.task,
      subject: {
        context: "company",
        kind: "personnel-action-request",
        id: props.idempotencyKey,
        version: "1",
      },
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

      return isAbortedByGuard(started)
        ? new ConflictError(
            "会社上の判断資格が変わったため申請を作成できません",
            "authority_changed",
          )
        : new UnexpectedError("人事変更申請を作成できません", { cause: started })
    }

    return {
      id: props.idempotencyKey,
      applicationId: started.number,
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

    const positionReference = new ValidatePersonnelPositionReferenceService().validate({
      input: props.action,
      expectedCompanyRevision: props.baseCompanyRevision,
    })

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

  private async readParticipants(
    requesterId: EmployeeId,
    targetCode: string,
  ): Promise<
    | Readonly<{ target: CompanyEmployeeDirectoryEntry | null; requester: Requester }>
    | UnexpectedError
  > {
    const directory = new CompanyEmployeeDirectory(this.c)

    const found = await Promise.all([
      directory.findByCode(targetCode),
      directory.findById(requesterId),
    ])

    const target = found[0]
    const requester = found[1]

    if (target instanceof Error || requester instanceof Error) {
      return new UnexpectedError("人事変更申請の参加者を取得できません", {
        cause: target instanceof Error ? target : requester,
      })
    }

    if (requester === null || requester.employeeCode === null) {
      return new UnexpectedError("申請者のCompany従業員が見つかりません")
    }

    return { target, requester: { ...requester, employeeCode: requester.employeeCode } }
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

  /** 公開中の人事変更申請の手続きを、会社の判断方針に読み替えて返す。 */
  private async readProcedure(): Promise<
    | Readonly<{ key: string; revision: number; policy: CompanyProcedureDecisionValue }>
    | ApplicationError
  > {
    const procedure = await new ReadSystemProcedure(this.c).execute({
      key: CreatePersonnelActionRequest.procedureKey,
    })

    if (procedure instanceof Error) {
      return new UnexpectedError("人事変更申請手続を取得できません", { cause: procedure })
    }

    if (
      procedure === null ||
      procedure.completionOperationKey !== CreatePersonnelActionRequest.operationKey
    ) {
      return new UnprocessableError("人事変更申請手続が構成されていません", "workflow_unresolvable")
    }

    let policyInput: unknown

    try {
      policyInput = JSON.parse(procedure.decisionPolicyJson)
    } catch (cause) {
      return new UnexpectedError("人事変更申請手続が不正です", { cause })
    }

    const policy = CompanyProcedureDecisionValue.parse(policyInput)

    return policy instanceof Error
      ? new UnexpectedError("人事変更申請手続が不正です", { cause: policy })
      : { key: procedure.key, revision: procedure.revision, policy }
  }

  private createAudit(
    props: Props,
    action: RequestableAction,
    accountId: AccountId,
    requesterId: EmployeeId,
    targetId: EmployeeId | null,
  ) {
    return createCompanySystemAuditEvent(this.c.var.uuid(), {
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
