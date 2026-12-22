import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { PersonnelActionRequestRecordAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-request-record.adapter"
import { CompanyRevisionGuardAdapter } from "@open-base/core/company/revision/infrastructure/adapters/core/company-revision-guard.adapter"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { CurrentOrganizationReadModelAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/current-organization-read-model.adapter"
import { ResolveOrganizationAuthorityAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/resolve-organization-authority.adapter"
import { FindPersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/find-personnel-action-request.adapter"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { readCompanyOrganizationLifecycleRevision } from "@/lib/company/operations/read-company-organization-lifecycle-revision"
import { ValidatePersonnelPositionReferenceService } from "@open-base/core/company/personnel/domain/services/validate-personnel-position-reference.service"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { resolveActiveSystemAccountId } from "@/api/http/accounts/resolve-active-system-account-id"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  UnprocessableError,
  ValidationError,
} from "@open-base/core/lib/errors"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import {
  CompanyOperationError,
  CompanyConflictError,
} from "@open-base/core/company/kernel/domain/errors"
import { GetLifecycleState } from "@/lib/company/operations/employee-lifecycle/get-lifecycle-state"
import { createCompanySystemAuditEvent } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/lib/create-company-system-audit-event"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/cases/procedure-key"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { StartSystemProcedure } from "@open-base/core/system/workflow/application/workflow/start-system-procedure"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"
import { OpenSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { OpenSystemProcedures } from "@open-base/core/system/workflow/interface/operations/open-system-procedures"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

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
  idempotencyKey: string
  baseCompanyRevision?: number
  baseEmployeeRevision: number
  baseOrganizationRevision: number | null
  createdAt: Date
}

type Props = Readonly<
  (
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
  ) &
    Execution
>

type Deps = Readonly<{
  requests: PersonnelActionRequestRecordAdapter
  revisions: CompanyRevisionGuardAdapter
}>

/** Companyの人事変更申請とSystemの判断手続を同じD1 batchで開始する。 */
export class CreatePersonnelActionRequest {
  static create(context: Context & { readonly var: Pick<Variables, "session" | "auditContext"> }) {
    const requests = new PersonnelActionRequestRecordAdapter(context)
    const revisions = new CompanyRevisionGuardAdapter(context)

    return new CreatePersonnelActionRequest(context, {
      requests,
      revisions,
    })
  }

  private static readonly procedureKey = procedureKeySchema.parse("personnel_action_request")
  private static readonly operationKey = "company.personnel-action.apply"

  constructor(
    private readonly c: Context & { readonly var: Pick<Variables, "session" | "auditContext"> },
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<CreatedPersonnelActionRequest | ApplicationError> {
    const action: PersonnelActionInput & Partial<Execution> = { ...props }

    delete action.idempotencyKey
    delete action.baseCompanyRevision
    delete action.baseEmployeeRevision
    delete action.baseOrganizationRevision
    delete action.createdAt

    const session = this.c.var.session

    if (session === null) {
      return new ForbiddenError("認証が必要です", "forbidden")
    }

    if (!session.hasPermission("employee:lifecycle:request")) {
      return new ForbiddenError("人事変更を申請する権限がありません", "forbidden")
    }

    if (
      props.baseCompanyRevision !== undefined &&
      (!Number.isSafeInteger(props.baseCompanyRevision) || props.baseCompanyRevision < 0)
    ) {
      return new ValidationError("確認した会社版が不正です", "personnel_action_invalid_transition")
    }

    const positionReference = new ValidatePersonnelPositionReferenceService().validate({
      input: action,
      expectedCompanyRevision: props.baseCompanyRevision,
    })

    if (positionReference !== null) {
      return new ValidationError(positionReference.message, "personnel_action_invalid_transition")
    }

    if (action.kind === "initial_state") {
      return new ValidationError(
        "この人事変更は専用の登録経路を使用してください",
        "personnel_action_invalid_transition",
      )
    }

    if (!Number.isFinite(props.createdAt.getTime())) {
      return new ValidationError("申請日時が不正です", "personnel_action_invalid_transition")
    }

    const directory = new OpenCompanyEmployeeDirectory(this.c)

    const employeeCode =
      action.kind === "corrected" ? action.replacementAction.employeeCode : action.employeeCode

    const [target, requester] = await Promise.all([
      directory.findByCode(employeeCode),
      directory.findById(session.employeeId),
    ])

    if (target instanceof Error || requester instanceof Error) {
      return new UnexpectedError("人事変更申請の参加者を取得できません", {
        cause: target instanceof Error ? target : requester,
      })
    }

    if (requester === null || requester.employeeCode === null) {
      return new UnexpectedError("申請者のCompany従業員が見つかりません")
    }

    const completed = await this.findCompletedRequest({
      idempotencyKey: props.idempotencyKey,
      input: action,
      requesterId: requester.id,
      employeeCode,
      baseCompanyRevision: props.baseCompanyRevision,
      baseEmployeeRevision: props.baseEmployeeRevision,
      baseOrganizationRevision: props.baseOrganizationRevision,
    })

    if (completed instanceof ApplicationError) {
      return completed
    }

    if (completed !== null) {
      return completed
    }

    const prospective = action.kind === "hire"

    if (!prospective && target === null) {
      return new ValidationError(
        "対象従業員が見つかりません",
        "personnel_action_invalid_transition",
      )
    }

    if (prospective && target !== null) {
      return new ConflictError("従業員コードはすでに使用されています", "idempotency_conflict")
    }

    const targetDepartmentCode = "departmentCode" in action ? (action.departmentCode ?? null) : null

    const authority = await this.validateAuthority({
      requesterId: requester.id,
      requesterCode: requester.employeeCode,
      targetId: target?.id ?? null,
      prospective,
      targetDepartmentCode,
    })

    if (authority instanceof ApplicationError) {
      return authority
    }

    const revision = await this.validateRevision({
      targetId: target?.id ?? null,
      prospective,
      employeeRevision: props.baseEmployeeRevision,
      organizationRevision: props.baseOrganizationRevision,
    })

    if (revision instanceof ApplicationError) {
      return revision
    }

    const procedure = await new OpenSystemProcedures(this.c)
      .withGuards({})
      .find(CreatePersonnelActionRequest.procedureKey)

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

    if (policy instanceof Error) {
      return new UnexpectedError("人事変更申請手続が不正です", { cause: policy })
    }

    const task = await new ResolveCompanyProcedureTask(this.c).resolveCompanyProcedureTask({
      policy,
      payload: action,
      applicant: {
        employeeId: requester.id,
        employeeCode: requester.employeeCode,
        employmentStatus: requester.employment?.status ?? null,
        organizationUnitId: requester.primaryAssignment?.organizationUnitId ?? null,
        organizationUnitCode: requester.primaryAssignment?.organizationUnitCode ?? null,
        organizationUnitName: requester.primaryAssignment?.organizationUnitName ?? null,
        positionTitle: requester.primaryAssignment?.positionTitle ?? null,
      },
      activatedAt: props.createdAt,
      afterTaskKey: null,
      authoritySubjectEmployeeId: target?.id ?? null,
      targetDepartmentCode,
      excludedEmployeeIds: new Set(target === null ? [requester.id] : [requester.id, target.id]),
    })

    if (task instanceof Error || task === null) {
      return new UnprocessableError("適用可能な承認手順がありません", "workflow_unresolvable", {
        cause: task instanceof Error ? task : undefined,
      })
    }

    const accountId = await resolveActiveSystemAccountId(this.c, session.accountId)

    if (accountId instanceof Error) {
      return new UnexpectedError("申請者のSystemアカウントを解決できません", {
        cause: accountId,
      })
    }

    const requestId = props.idempotencyKey
    const seriesId = props.idempotencyKey
    const payload = CanonicalSystemJsonValue.create(action)

    if (payload instanceof Error) {
      return new UnexpectedError("人事変更申請を正規化できません", { cause: payload })
    }

    const fingerprint = await new FingerprintPersonnelActionService().fingerprint(
      target?.id ?? `prospective:${employeeCode}`,
      action,
      props.baseCompanyRevision,
    )

    const createdAtSeconds = Math.floor(props.createdAt.getTime() / 1_000)

    const audit = createCompanySystemAuditEvent(this.c.var.uuid(), {
      actorAccountId: String(accountId),
      actorEmployeeId: requester.id,
      action: "employee.lifecycle.requested",
      targetType: "employee",
      targetId: target === null ? null : String(target.id),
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
      requestAudit: this.c.var.auditContext,
    })

    if (audit instanceof Error) {
      return new UnexpectedError("人事変更申請の監査記録を作成できません", { cause: audit })
    }

    const subjectSnapshotJson =
      action.kind === "hire"
        ? JSON.stringify({
            employeeCode: action.employeeCode,
            employeeName: action.employeeName,
          })
        : null

    const systemWriter = new OpenSystemWorkflow(this.c).withGuards({ startGuards: task.guards })

    const writer: SystemWorkflowWriter = {
      start: async (input) => {
        const systemStatements = systemWriter.prepareStartStatements(input)
        const finalNumberRead = systemStatements.at(-1)

        if (finalNumberRead === undefined) {
          return new Error("System proposal number read is missing")
        }

        const association = this.deps.requests.prepareInsert({
          id: requestId,
          systemProposalSeriesId: seriesId,
          targetEmployeeId: target?.id ?? null,
          subjectSnapshotJson,
          targetDepartmentCode,
          kind: action.kind,
          payloadJson: payload.toString(),
          payloadFingerprint: fingerprint,
          requestedByEmployeeId: requester.id,
          baseEmployeeRevision: props.baseEmployeeRevision,
          baseOrganizationRevision: props.baseOrganizationRevision,
          baseCompanyRevision: props.baseCompanyRevision ?? null,
          createdAt: createdAtSeconds,
        })

        const companyRevisionStatement =
          props.baseCompanyRevision === undefined
            ? null
            : this.deps.revisions.statement({
                organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
                expectedRevision: props.baseCompanyRevision,
              })

        if (companyRevisionStatement instanceof Error) {
          return companyRevisionStatement
        }

        const companyRevisionGuard =
          companyRevisionStatement === null ? [] : [companyRevisionStatement]

        try {
          const results = await this.c.env.DB.batch<{ number: number }>([
            ...companyRevisionGuard,
            ...systemStatements.slice(0, -1),
            association,
            abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
            ...new OpenAuditWriter(this.c).prepareAppend(audit),
            finalNumberRead,
          ])

          return results.at(-1)?.results.at(0)?.number ?? new Error("proposal number is missing")
        } catch (cause) {
          return cause instanceof Error
            ? cause
            : new Error("failed to create personnel action request", { cause })
        }
      },
      decide: (input) => systemWriter.decide(input),
      cancel: (input) => systemWriter.cancel(input),
      reassign: (input) => systemWriter.reassign(input),
    }

    const started = await new StartSystemProcedure(this.c, { writer }).execute({
      seriesId,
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
        id: requestId,
        version: "1",
      },
    })

    if (started instanceof Error) {
      const completedAfterRace = await this.findCompletedRequest({
        idempotencyKey: props.idempotencyKey,
        input: action,
        requesterId: requester.id,
        employeeCode,
        baseCompanyRevision: props.baseCompanyRevision,
        baseEmployeeRevision: props.baseEmployeeRevision,
        baseOrganizationRevision: props.baseOrganizationRevision,
      })

      if (completedAfterRace !== null) {
        return completedAfterRace
      }

      if (isAbortedByGuard(started)) {
        return new ConflictError(
          "会社上の判断資格が変わったため申請を作成できません",
          "authority_changed",
        )
      }

      return new UnexpectedError("人事変更申請を作成できません", { cause: started })
    }

    return {
      id: requestId,
      applicationId: started.number,
      targetEmployeeId: target?.id ?? null,
      targetEmployeeCode: employeeCode,
      kind: action.kind,
      status: "pending",
      currentStep: task.key,
      createdAt: props.createdAt.toISOString(),
      replayed: false,
    }
  }

  private async findCompletedRequest(input: {
    idempotencyKey: string
    input: PersonnelActionInput
    requesterId: EmployeeId
    employeeCode: string
    baseCompanyRevision?: number
    baseEmployeeRevision: number
    baseOrganizationRevision: number | null
  }): Promise<CreatedPersonnelActionRequest | ApplicationError | null> {
    const session = this.c.var.session

    if (session === null) {
      return new ForbiddenError("認証が必要です", "forbidden")
    }

    const requests = new FindPersonnelActionRequestAdapter(this.c)

    const existing = await requests.findPersonnelActionRequest(session, {
      id: input.idempotencyKey,
    })

    if (existing instanceof CompanyConflictError) {
      return new ConflictError(existing.message, existing.code)
    }

    if (existing instanceof CompanyOperationError) {
      return new UnexpectedError("完了済み人事変更申請を検証できません", { cause: existing })
    }

    if (existing === null) {
      return null
    }

    const fingerprint = await new FingerprintPersonnelActionService().fingerprint(
      existing.targetEmployeeId ?? `prospective:${input.employeeCode}`,
      input.input,
      input.baseCompanyRevision,
    )

    if (
      existing.payloadFingerprint !== fingerprint ||
      existing.requestedByEmployeeId !== input.requesterId ||
      existing.targetEmployeeCode !== input.employeeCode ||
      existing.baseEmployeeRevision !== input.baseEmployeeRevision ||
      existing.baseCompanyRevision !== (input.baseCompanyRevision ?? null) ||
      existing.baseOrganizationRevision !== input.baseOrganizationRevision
    ) {
      return new ConflictError(
        "Idempotency-Key is already used by another personnel action request",
        "idempotency_conflict",
      )
    }

    return {
      id: existing.id,
      applicationId: existing.applicationId,
      targetEmployeeId: existing.targetEmployeeId,
      targetEmployeeCode: existing.targetEmployeeCode,
      kind: existing.kind,
      status: existing.status,
      currentStep: existing.currentStep,
      createdAt: new Date(existing.createdAt * 1_000).toISOString(),
      replayed: true,
    }
  }

  private async validateAuthority(input: {
    requesterId: EmployeeId
    requesterCode: string
    targetId: EmployeeId | null
    prospective: boolean
    targetDepartmentCode: string | null
  }): Promise<true | ApplicationError> {
    const session = this.c.var.session

    if (session?.hasPermission("employee:lifecycle:read:all")) {
      return true
    }

    if (input.prospective) {
      const organizations = new CurrentOrganizationReadModelAdapter(this.c)
      const organization = await organizations.loadCurrentOrganization()

      if (organization instanceof Error) {
        return new UnexpectedError("組織スコープを解決できません", { cause: organization })
      }

      return input.targetDepartmentCode !== null &&
        organization.managerByDepartmentCode.get(input.targetDepartmentCode) === input.requesterCode
        ? true
        : new ForbiddenError("対象組織への入社を申請できません", "forbidden")
    }

    if (input.targetId === null) {
      return new ForbiddenError("対象従業員の人事変更を申請できません", "forbidden")
    }

    const organizationAuthority = new ResolveOrganizationAuthorityAdapter(this.c)

    const authority = await organizationAuthority.resolveOrganizationAuthority(
      input.requesterId,
      input.targetId,
    )

    if (authority instanceof Error) {
      return new UnexpectedError("組織スコープを解決できません", { cause: authority })
    }

    return authority.managementChain || authority.departmentManager
      ? true
      : new ForbiddenError("対象従業員の人事変更を申請できません", "forbidden")
  }

  private async validateRevision(input: {
    targetId: EmployeeId | null
    prospective: boolean
    employeeRevision: number
    organizationRevision: number | null
  }): Promise<true | ApplicationError> {
    if (!Number.isInteger(input.employeeRevision) || input.employeeRevision < 0) {
      return new ValidationError("人事revisionが不正です", "personnel_action_stale")
    }

    if (input.prospective) {
      const revision = await readCompanyOrganizationLifecycleRevision({ database: this.c.env.DB })

      if (revision instanceof Error) {
        return new UnexpectedError("人事情報を確認できません", { cause: revision })
      }

      return input.employeeRevision === 0 &&
        (input.organizationRevision === null || input.organizationRevision === revision)
        ? true
        : new ConflictError("人事情報が更新されています", "personnel_action_stale")
    }

    if (input.targetId === null) {
      return new ValidationError("対象従業員が不正です", "personnel_action_invalid_transition")
    }

    const state = await new GetLifecycleState(this.c).run({ employeeId: input.targetId })

    if (state instanceof CompanyOperationError) {
      return new UnexpectedError("従業員の人事状態を取得できません", { cause: state })
    }

    return state.employeeRevision === input.employeeRevision &&
      (input.organizationRevision === null ||
        state.organizationRevision === input.organizationRevision)
      ? true
      : new ConflictError("人事情報が更新されています", "personnel_action_stale")
  }
}
