import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { type PersonnelActionKind } from "@open-base/core/company/employment/lib/personnel-action-kind"
import { type PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import { type AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { type PersonnelActionSummary } from "@open-base/core/company/personnel/lib/personnel-action-summary"
import { type DirectPersonnelActionCommand } from "@open-base/core/company/personnel/domain/values/direct-personnel-action-command.value"
import {
  type PersonnelActionProjection,
  ProjectPersonnelActionService,
} from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import {
  type LifecycleSchedule,
  type LifecycleVersionMutation,
} from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { type CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  type OrganizationUnitReadPort,
  type WorkforceSnapshotReadPort,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { type ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import {
  CompanyOperationError,
  CompanyValidationError,
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { type CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { ValidatePersonnelPositionReferenceService } from "@open-base/core/company/personnel/domain/services/validate-personnel-position-reference.service"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { ValidatePersonnelOrganizationChange } from "@open-base/core/company/personnel/interface/queries/validate-personnel-organization-change"

type PersonnelActionRecord = {
  id: string
  employeeId: EmployeeId
  kind: PersonnelActionKind
  eventOn: string
  recordedAt: number
  recordedByAccountId: AccountId | null
  requestedByEmployeeId: EmployeeId | null
  sourceType: "application" | "direct" | "system"
  sourceApplicationId: number | null
  correctsActionId: string | null
  operationId: string
  payloadFingerprint: string
  summary: PersonnelActionSummary
}

type PersonnelActionPersistenceProps = {
  command: DirectPersonnelActionCommand
  action: PersonnelActionRecord
  projection: PersonnelActionProjection
  scheduleBefore: LifecycleSchedule
  businessDate: string
  employeeCodes: ReadonlyMap<EmployeeId, string>
  revisions: {
    employeeRevision: number
    organizationRevision: number
  }
  prospectiveEmployee?: {
    code: string
    name: string
    email?: string | null
    accountId?: string
  }
}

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

type Deps = Readonly<{
  organization: OrganizationUnitReadPort
  workforce: WorkforceSnapshotReadPort
  lifecycle: ReadEmployeeLifecycle
  actions: Readonly<{
    findByOperationId: (
      operationId: string,
    ) => Promise<PersonnelActionRecord | null | CompanyOperationError>
    findById: (id: string) => Promise<PersonnelActionRecord | null | CompanyOperationError>
    hasCorrection: (actionId: string) => Promise<boolean | CompanyOperationError>
    loadMutationsForAction: (
      actionId: string,
    ) => Promise<ReadonlyArray<LifecycleVersionMutation> | CompanyOperationError>
  }>
  write: (
    props: PersonnelActionPersistenceProps,
  ) => Promise<PersonnelActionRecord | CompanyOperationError>
}>

type Execution = {
  session: CompanyPersonnelSession
  employeeId: EmployeeId
  idempotencyKey: string
  expectedCompanyRevision?: number
  expectedEmployeeRevision: number
  expectedOrganizationRevision: number | null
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

/** 人事発令を適用する。 */
export class ApplyDirectPersonnelAction {
  private static readonly idempotencyKeySchema = z.string().min(1).max(200)
  private static readonly revisionSchema = z.number().int().nonnegative()

  private static actionEventOn(input: PersonnelActionInput): string {
    return input.kind === "retired" ? input.retirementOn : input.eventOn
  }

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<{ action: PersonnelActionRecord; replayed: boolean } | CompanyOperationError> {
    const result = await this.applyObserved({
      input: omitKeys(props, [
        "session",
        "employeeId",
        "idempotencyKey",
        "expectedCompanyRevision",
        "expectedEmployeeRevision",
        "expectedOrganizationRevision",
      ]),
      session: props.session,
      employeeId: props.employeeId,
      idempotencyKey: props.idempotencyKey,
      expectedCompanyRevision: props.expectedCompanyRevision,
      expectedEmployeeRevision: props.expectedEmployeeRevision,
      expectedOrganizationRevision: props.expectedOrganizationRevision,
    })

    if (
      !(result instanceof CompanyValidationError || result instanceof CompanyConflictError) ||
      ApplyDirectPersonnelAction.finalRejectionCodes.has(result.code)
    ) {
      return result
    }

    // 呼出し側が確認した後に同じ従業員の人事情報が確定すると、発令の読取や投影は確認していない状態に
    // 対する検証になり、不正な遷移や投影の不一致として失敗する。確認した版が古い発令として返し、
    // 呼出し側に再確認させる。版が変わっていなければ、検証の結果をそのまま返す。
    const current = await this.deps.lifecycle.loadRevisions(props.employeeId)

    if (current instanceof CompanyOperationError) {
      return result
    }

    return current.employeeRevision === props.expectedEmployeeRevision
      ? result
      : new CompanyConflictError("従業員の人事情報が更新されています", "personnel_action_stale", {
          cause: result,
        })
  }

  /** 古い版の判定を必要としない失敗。入力、権限、冪等キーの誤りは版の再確認で結果が変わらない。 */
  private static readonly finalRejectionCodes: ReadonlySet<string> = new Set([
    "personnel_action_stale",
    "idempotency_conflict",
  ])

  private async applyObserved(
    command: DirectPersonnelActionCommand,
  ): Promise<{ action: PersonnelActionRecord; replayed: boolean } | CompanyOperationError> {
    if (!command.session.hasPermission("employee:lifecycle:apply")) {
      return new CompanyForbiddenError("人事発令を確定する権限がありません", "forbidden")
    }

    const operationResult = ApplyDirectPersonnelAction.idempotencyKeySchema.safeParse(
      command.idempotencyKey,
    )

    const employeeRevisionResult = ApplyDirectPersonnelAction.revisionSchema.safeParse(
      command.expectedEmployeeRevision,
    )

    const organizationRevisionResult = z
      .union([ApplyDirectPersonnelAction.revisionSchema, z.null()])
      .safeParse(command.expectedOrganizationRevision)

    const companyRevisionResult = ApplyDirectPersonnelAction.revisionSchema
      .optional()
      .safeParse(command.expectedCompanyRevision)

    if (
      !companyRevisionResult.success ||
      !operationResult.success ||
      !employeeRevisionResult.success ||
      !organizationRevisionResult.success
    ) {
      return new CompanyValidationError(
        "人事発令の競合制御入力が不正です",
        "personnel_action_stale",
      )
    }

    const referenceError = new ValidatePersonnelPositionReferenceService().validate(command)

    if (referenceError !== null) {
      return referenceError
    }

    const fingerprint = await new FingerprintPersonnelActionService().fingerprint(
      command.employeeId,
      command.input,
      command.expectedCompanyRevision,
    )

    const actionRepository = this.deps.actions
    const existing = await actionRepository.findByOperationId(command.idempotencyKey)

    if (existing instanceof CompanyOperationError) {
      return existing
    }

    if (existing !== null) {
      return this.classifyReplay(existing, command, fingerprint)
    }

    const lifecycleRepository = this.deps.lifecycle

    const now = this.c.var.now().toISOString()

    const businessDate = new ResolveCompanyBusinessDateService().resolve({
      now,
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (typeof businessDate !== "string") {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_timezone_unavailable",
        {
          cause: businessDate,
        },
      )
    }

    const results = await Promise.all([
      lifecycleRepository.loadSchedule(command.employeeId),
      lifecycleRepository.loadOrganizationSchedules(),
      lifecycleRepository.loadReferences(businessDate),
      lifecycleRepository.loadRevisions(command.employeeId),
    ])

    const schedule = results[0]
    const organizationSchedules = results[1]
    const references = results[2]
    const revisions = results[3]

    for (const result of [schedule, organizationSchedules, references, revisions]) {
      if (result instanceof CompanyOperationError) {
        return result
      }
    }

    const loadedSchedule = schedule as LifecycleSchedule
    const loadedOrganizationSchedules = organizationSchedules as ReadonlyArray<LifecycleSchedule>
    const loadedReferences = references as Exclude<typeof references, CompanyOperationError>
    const loadedRevisions = revisions as Exclude<typeof revisions, CompanyOperationError>

    if (loadedRevisions.employeeRevision !== command.expectedEmployeeRevision) {
      return new CompanyConflictError(
        "従業員の人事情報が更新されています",
        "personnel_action_stale",
      )
    }

    const target = loadedReferences.employees.find((employee) => employee.id === command.employeeId)

    const commandEmployeeCode =
      command.input.kind === "corrected"
        ? command.input.replacementAction.employeeCode
        : command.input.employeeCode

    if (target === undefined || target.code !== commandEmployeeCode) {
      return new CompanyValidationError(
        "対象従業員が一致しません",
        "personnel_action_invalid_transition",
      )
    }

    let correction:
      | {
          mutations: ReadonlyArray<LifecycleVersionMutation>
          alreadyCorrected: boolean
        }
      | undefined

    if (command.input.kind === "corrected") {
      const results2 = await Promise.all([
        actionRepository.loadMutationsForAction(command.input.correctsActionId),
        actionRepository.hasCorrection(command.input.correctsActionId),
        actionRepository.findById(command.input.correctsActionId),
      ])

      const mutations = results2[0]
      const alreadyCorrected = results2[1]
      const original = results2[2]

      if (
        mutations instanceof CompanyOperationError ||
        alreadyCorrected instanceof CompanyOperationError ||
        original instanceof CompanyOperationError
      ) {
        return [mutations, alreadyCorrected, original].find(
          (result): result is CompanyOperationError => result instanceof CompanyOperationError,
        ) as CompanyOperationError
      }

      if (original === null || original.employeeId !== command.employeeId) {
        return new CompanyValidationError(
          "訂正対象の人事発令が見つかりません",
          "personnel_action_invalid_transition",
        )
      }

      correction = { mutations, alreadyCorrected }
    }

    const actionId = this.c.var.uuid()
    const recordedAt = Math.floor(Date.parse(now) / 1_000)

    const projected = new ProjectPersonnelActionService().project({
      schedule: loadedSchedule,
      organizationSchedules: loadedOrganizationSchedules,
      departments: loadedReferences.departments,
      employees: loadedReferences.employees,
      command: {
        actionId,
        employeeId: command.employeeId,
        recordedAt,
        input: command.input,
        correction,
      },
    })

    if (projected instanceof CompanyOperationError) {
      return projected
    }

    if (
      projected.affectsOrganization &&
      command.expectedOrganizationRevision !== loadedRevisions.organizationRevision
    ) {
      return new CompanyConflictError("組織情報が更新されています", "personnel_action_stale")
    }

    if (projected.affectsOrganization) {
      const validation = await new ValidatePersonnelOrganizationChange(this.c).execute({
        organization: this.deps.organization,
        workforce: this.deps.workforce,
        actionId,
        employeeId: command.employeeId,
        expectedRevision: loadedRevisions.organizationRevision,
        businessDate,
        recordedAt,
        actorAccountId: String(command.session.accountId),
        reason: `personnel_action:${command.input.kind}`,
        evidenceReferences: [
          {
            context: "company",
            kind: "personnel_action",
            id: actionId,
            version: String(loadedRevisions.employeeRevision + 1),
          },
        ],
        projection: projected,
      })

      if (validation !== null) {
        return validation
      }
    }

    const action: PersonnelActionRecord = {
      id: actionId,
      employeeId: command.employeeId,
      kind: command.input.kind,
      eventOn: ApplyDirectPersonnelAction.actionEventOn(command.input),
      recordedAt,
      recordedByAccountId: command.session.accountId,
      requestedByEmployeeId: command.session.employeeId,
      sourceType: "direct",
      sourceApplicationId: null,
      correctsActionId: command.input.kind === "corrected" ? command.input.correctsActionId : null,
      operationId: command.idempotencyKey,
      payloadFingerprint: fingerprint,
      summary: projected.summary,
    }

    return this.persist({
      command,
      action,
      projection: projected,
      scheduleBefore: loadedSchedule,
      businessDate,
      employeeCodes: new Map(
        loadedReferences.employees.map((employee) => [employee.id, employee.code]),
      ),
      revisions: loadedRevisions,
    })
  }

  private classifyReplay(
    existing: PersonnelActionRecord,
    command: DirectPersonnelActionCommand,
    fingerprint: string,
  ): { action: PersonnelActionRecord; replayed: true } | CompanyOperationError {
    if (
      existing.employeeId !== command.employeeId ||
      existing.recordedByAccountId !== command.session.accountId ||
      existing.requestedByEmployeeId !== command.session.employeeId ||
      existing.payloadFingerprint !== fingerprint ||
      existing.sourceType !== "direct"
    ) {
      return new CompanyConflictError(
        "冪等キーが別の人事発令に使われています",
        "idempotency_conflict",
      )
    }

    return { action: existing, replayed: true }
  }

  private async persist(
    props: PersonnelActionPersistenceProps,
  ): Promise<{ action: PersonnelActionRecord; replayed: boolean } | CompanyOperationError> {
    const writeResult = await this.deps.write(props)

    if (!(writeResult instanceof CompanyOperationError)) {
      return { action: writeResult, replayed: false }
    }

    const raced = await this.deps.actions.findByOperationId(props.action.operationId)

    if (!(raced instanceof CompanyOperationError) && raced !== null) {
      return this.classifyReplay(raced, props.command, props.action.payloadFingerprint)
    }

    return writeResult
  }
}
