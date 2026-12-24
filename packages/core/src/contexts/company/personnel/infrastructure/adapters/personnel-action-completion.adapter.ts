import type { Context } from "@open-base/core/lib/database/execution-context"
import { ValidateOrganizationChange } from "@open-base/core/company/organization/interface/operations/validate-organization-change"
import { ReadOrganizationWorkforceSnapshot } from "@open-base/core/company/organization/interface/queries/read-organization-workforce-snapshot"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { LifecycleVersionMutation } from "@open-base/core/company/personnel/domain/values/lifecycle-version-mutation.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import { ProjectPersonnelActionService } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import { WorkforceMemberValue } from "@open-base/core/company/organization/domain/values/workforce-member.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { z } from "zod"
import type { DirectPersonnelActionCommand } from "@open-base/core/company/personnel/domain/values/direct-personnel-action-command.value"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"
import { LatestLifecycleScheduleValue } from "@open-base/core/company/workforce/domain/values/latest-lifecycle-schedule.value"
import { EmployeeSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-snapshot.value"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/values/personnel-action-projection.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"

/** 確定する前の発令を組織の変更として確かめる入力。 */
type OrganizationChangeSource = Readonly<{
  actionId: string
  expectedRevision: number
  businessDate: string
  recordedAt: number
  actorAccountId: string
  reason: string
  evidenceReferences: ReadonlyArray<EvidenceReference>
  projection: PersonnelActionProjection
}>

type PreparedPersonnelActionCompletion = {
  action: PersonnelActionRecord
  persistence: ConfirmedPersonnelAction
}

/** 直接の発令、入社、承認済みの申請のどれについても、現在の履歴に発令を投影して検証し、保存する形を準備する。 */
export class PersonnelActionCompletionAdapter {
  private static readonly revisionSchema = z.number().int().nonnegative()

  /** 古い版の判定を必要としない失敗。入力、権限、冪等キーの誤りは版の再確認で結果が変わらない。 */
  private static readonly finalRejectionCodes: ReadonlySet<string> = new Set([
    "personnel_action_stale",
    "personnel_action_invalid_revision",
    "idempotency_conflict",
  ])

  private static actionEventOn(input: PersonnelActionInputValue["action"]): string {
    return input.kind === "retired" ? input.retirementOn : input.eventOn
  }

  private static canonicalOrganizationChange(props: OrganizationChangeSource) {
    try {
      const operationId = WorkforceIdValue.restore("personnel_action", props.actionId)
      const recordedAt = props.recordedAt * 1_000
      const assignments: OrgAssignmentPeriod[] = []
      const responsibilities: OrgResponsibilityPeriod[] = []

      for (const mutation of props.projection.mutations) {
        if (mutation.periodType === "assignment") {
          const period = mutation.after

          assignments.push({
            periodId: WorkforceIdValue.restore("period", period.periodId),
            revision: period.revision,
            employmentId: period.employmentPeriodId,
            employeeId: period.employeeId,
            organizationUnitId: period.organizationUnitId,
            assignmentType: period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
            positionTitle: period.positionTitle,
            managerEmployeeId: period.managerEmployeeId,
            startsOn: CalendarDateValue.restore(period.startsOn),
            endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
            isVoid: period.isVoid,
            recordedByActionId: operationId,
            recordedAt,
          })

          continue
        }

        if (mutation.periodType !== "responsibility") {
          continue
        }

        const period = mutation.after

        responsibilities.push({
          periodId: WorkforceIdValue.restore("period", period.periodId),
          revision: period.revision,
          employmentId: period.employmentId,
          employeeId: period.employeeId,
          organizationUnitId: period.organizationUnitId,
          responsibilityType: WorkforceResponsibilityTypeValue.fromPersonnelAction(
            period.responsibilityType,
          ).type,
          startsOn: CalendarDateValue.restore(period.startsOn),
          endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
          isVoid: period.isVoid,
          recordedByActionId: operationId,
          recordedAt,
        })
      }

      return {
        operationId,
        expectedRevision: props.expectedRevision,
        asOf: CalendarDateValue.restore(props.businessDate),
        recordedAt,
        actorAccountId: props.actorAccountId,
        reason: props.reason,
        evidenceReferences: props.evidenceReferences,
        organizationUnits: [],
        unitPeriods: [],
        assignments,
        responsibilities,
      }
    } catch (cause) {
      return new CompanyValidationError(
        "組織変更を共通形式へ変換できません",
        "personnel_action_invalid",
        { cause },
      )
    }
  }

  private async validateCanonicalOrganizationChange(
    props: OrganizationChangeSource &
      Readonly<{
        employeeId: EmployeeId
        prospectiveEmployee?: Readonly<{ id: EmployeeId; code: string; name: string }>
      }>,
  ): Promise<CompanyOperationError | null> {
    const change = PersonnelActionCompletionAdapter.canonicalOrganizationChange(props)

    if (change instanceof CompanyOperationError) {
      return change
    }

    const result = await new ValidateOrganizationChange(this.c).execute({
      change,
      members: await this.projectedMembers({ ...props, asOf: change.asOf }),
    })

    if (result.kind === "valid") {
      return null
    }

    if (result.kind === "conflict") {
      return new CompanyConflictError("組織情報が更新されています", "personnel_action_stale")
    }

    if (result.kind === "invalid") {
      return this.invalidTransition(result.error)
    }

    return this.organizationUnavailable(result.cause)
  }

  /**
   * まだ保存していない雇用と状態を、読み取った従業員に重ねる。採用が決まる前の従業員は保存した中に無いので、
   * 同じ保存で追加する氏名、雇用、状態だけを補う。所属と責任は組織の変更で一度だけ重ねる。
   */
  private async projectedMembers(
    props: Readonly<{
      employeeId: EmployeeId
      prospectiveEmployee?: Readonly<{ id: EmployeeId; code: string; name: string }>
      projection: PersonnelActionProjection
      asOf: CalendarDate
    }>,
  ): Promise<ReadonlyArray<WorkforceMemberValue> | Error> {
    const current = await new ReadOrganizationWorkforceSnapshot(this.c).readAllSnapshot(props.asOf)

    if (!current.ok) {
      return new Error("workforce snapshot is unavailable", { cause: current.cause })
    }

    const lifecycle = new LatestLifecycleScheduleValue(props.projection.schedule)
      .toWorkforceSchedules()
      .find((schedule) => schedule.employeeId === props.employeeId)

    if (lifecycle === undefined) {
      return new Error("prospective employee lifecycle was not projected")
    }

    if (props.prospectiveEmployee !== undefined) {
      return [
        ...current.members,
        new WorkforceMemberValue({
          employee: new EmployeeSnapshotValue({
            id: props.employeeId,
            officialName: props.prospectiveEmployee.name,
            employeeCode: props.prospectiveEmployee.code,
            email: null,
            phone: null,
          }),
          schedule: new WorkforceScheduleValue({
            employeeId: props.employeeId,
            employments: lifecycle.employments,
            statuses: lifecycle.statuses,
            assignments: [],
            responsibilities: [],
          }),
          accountLink: null,
        }),
      ]
    }

    if (!current.members.some((member) => member.employee.id === props.employeeId)) {
      return new Error("employee workforce snapshot is missing")
    }

    return current.members.map((member) =>
      member.employee.id === props.employeeId
        ? member.withSchedule(
            new WorkforceScheduleValue({
              employeeId: member.schedule.employeeId,
              baselineState: member.schedule.baselineState,
              employments: lifecycle.employments,
              statuses: lifecycle.statuses,
              assignments: member.schedule.assignments,
              responsibilities: member.schedule.responsibilities,
            }),
          )
        : member,
    )
  }

  private invalidTransition(cause: Error): CompanyConflictError {
    return new CompanyConflictError(
      "人事発令後の組織状態が不正です",
      "personnel_action_invalid_transition",
      { cause },
    )
  }

  private organizationUnavailable(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "組織変更を安全に検証できません",
      "organization_change_unavailable",
      { cause },
    )
  }

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 呼出し側が確認した後に同じ従業員の人事情報が確定すると、発令の読取や投影は確認していない状態に対する検証になり、
   * 不正な遷移や投影の不一致として失敗する。その失敗は、確認した版が古い発令として返し、呼出し側に再確認させる。
   * 版が変わっていなければ、失敗をそのまま返す。
   */
  async explainRejection(
    props: Readonly<{
      employeeId: EmployeeId
      expectedEmployeeRevision: number
      rejection: CompanyOperationError
    }>,
  ): Promise<CompanyOperationError> {
    if (
      !(
        props.rejection instanceof CompanyValidationError ||
        props.rejection instanceof CompanyConflictError ||
        props.rejection instanceof CompanyUnavailableError
      ) ||
      PersonnelActionCompletionAdapter.finalRejectionCodes.has(props.rejection.code)
    ) {
      return props.rejection
    }

    const revisions = await new ReadEmployeeLifecycle(this.c).loadRevisions(props.employeeId)

    return revisions instanceof CompanyOperationError ||
      revisions.employeeRevision === props.expectedEmployeeRevision
      ? props.rejection
      : new CompanyConflictError("従業員の人事情報が更新されています", "personnel_action_stale", {
          cause: props.rejection,
        })
  }

  async prepare(command: {
    session: CompanyPersonnelSession
    employeeId: EmployeeId | null
    input: PersonnelActionInputValue["action"]
    sourceApplicationId: number | null
    idempotencyKey?: string
    requestedByEmployeeId: EmployeeId
    expectedCompanyRevision?: number
    expectedEmployeeRevision: number
    expectedOrganizationRevision: number | null
    payloadFingerprint: string
  }): Promise<PreparedPersonnelActionCompletion | CompanyOperationError> {
    const employeeRevisionResult = PersonnelActionCompletionAdapter.revisionSchema.safeParse(
      command.expectedEmployeeRevision,
    )

    const organizationRevisionResult = z
      .union([PersonnelActionCompletionAdapter.revisionSchema, z.null()])
      .safeParse(command.expectedOrganizationRevision)

    const companyRevisionResult = PersonnelActionCompletionAdapter.revisionSchema
      .optional()
      .safeParse(command.expectedCompanyRevision)

    if (
      !companyRevisionResult.success ||
      !employeeRevisionResult.success ||
      !organizationRevisionResult.success
    ) {
      return new CompanyValidationError(
        "人事発令の競合制御入力が不正です",
        "personnel_action_invalid_revision",
      )
    }

    if (command.employeeId === null && command.input.kind !== "hire") {
      return new CompanyValidationError("対象従業員が一致しません", "personnel_action_invalid")
    }

    const referenceError = new PersonnelActionInputValue({
      action: command.input,
    }).positionReferenceError(command.expectedCompanyRevision)

    if (referenceError !== null) {
      return referenceError
    }

    const operationId =
      command.sourceApplicationId === null
        ? command.idempotencyKey
        : `application:${command.sourceApplicationId}`

    if (operationId === undefined) {
      return new CompanyValidationError("冪等キーが必要です", "idempotency_key_required")
    }

    const actionRepository = new PersonnelActionAdapter(this.c)
    const existing = await actionRepository.findByOperationId(operationId)

    if (existing instanceof CompanyOperationError) {
      return existing
    }

    if (existing !== null) {
      return new CompanyConflictError("申請はすでに人事発令へ反映されています", "already_decided")
    }

    const lifecycleRepository = new ReadEmployeeLifecycle(this.c)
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

    const allocatedEmployeeId =
      command.employeeId ?? WorkforceIdValue.restore("employee", this.c.var.uuid())

    const loaded = await Promise.all([
      lifecycleRepository.loadSchedule(allocatedEmployeeId),
      lifecycleRepository.loadOrganizationSchedules(),
      lifecycleRepository.loadReferences(businessDate),
      lifecycleRepository.loadRevisions(allocatedEmployeeId),
    ])

    const schedule = loaded[0]
    const organizationSchedules = loaded[1]
    const references = loaded[2]
    const revisions = loaded[3]

    for (const result of [schedule, organizationSchedules, references, revisions]) {
      if (result instanceof CompanyOperationError) {
        return result
      }
    }

    const loadedSchedule = schedule as LifecycleSchedule
    const loadedOrganizationSchedules = organizationSchedules as ReadonlyArray<LifecycleSchedule>
    const loadedReferences = references as Exclude<typeof references, CompanyOperationError>

    const effectiveReferences =
      command.employeeId === null && command.input.kind === "hire"
        ? {
            ...loadedReferences,
            employees: [
              ...loadedReferences.employees,
              { id: allocatedEmployeeId, code: command.input.employeeCode },
            ],
          }
        : loadedReferences

    const loadedRevisions = revisions as Exclude<typeof revisions, CompanyOperationError>

    if (loadedRevisions.employeeRevision !== command.expectedEmployeeRevision) {
      return new CompanyConflictError(
        "従業員の人事情報が更新されています",
        "personnel_action_stale",
      )
    }

    const target = effectiveReferences.employees.find(
      (employee) => employee.id === allocatedEmployeeId,
    )

    const commandEmployeeCode =
      command.input.kind === "corrected"
        ? command.input.replacementAction.employeeCode
        : command.input.employeeCode

    if (target === undefined || target.code !== commandEmployeeCode) {
      return new CompanyValidationError("対象従業員が一致しません", "personnel_action_invalid")
    }

    let correction:
      | { mutations: ReadonlyArray<LifecycleVersionMutation>; alreadyCorrected: boolean }
      | undefined

    if (command.input.kind === "corrected") {
      const loaded = await Promise.all([
        actionRepository.loadMutationsForAction(command.input.correctsActionId),
        actionRepository.hasCorrection(command.input.correctsActionId),
        actionRepository.findById(command.input.correctsActionId),
      ])

      const mutations = loaded[0]
      const alreadyCorrected = loaded[1]
      const original = loaded[2]

      if (
        mutations instanceof CompanyOperationError ||
        alreadyCorrected instanceof CompanyOperationError ||
        original instanceof CompanyOperationError
      ) {
        return [mutations, alreadyCorrected, original].find(
          (result): result is CompanyOperationError => result instanceof CompanyOperationError,
        ) as CompanyOperationError
      }

      if (original === null || original.employeeId !== allocatedEmployeeId) {
        return new CompanyConflictError(
          "訂正対象の人事発令が見つかりません",
          "personnel_action_unavailable",
        )
      }

      correction = { mutations, alreadyCorrected }
    }

    const actionId = this.c.var.uuid()
    const recordedAt = Math.floor(Date.parse(now) / 1_000)

    const projected = new ProjectPersonnelActionService().project({
      schedule: loadedSchedule,
      organizationSchedules: loadedOrganizationSchedules,
      departments: effectiveReferences.departments,
      employees: effectiveReferences.employees,
      command: {
        actionId,
        employeeId: allocatedEmployeeId,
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
      const validation = await this.validateCanonicalOrganizationChange({
        actionId,
        employeeId: allocatedEmployeeId,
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
        prospectiveEmployee:
          command.employeeId === null && command.input.kind === "hire"
            ? {
                id: allocatedEmployeeId,
                code: command.input.employeeCode,
                name: command.input.employeeName,
              }
            : undefined,
      })

      if (validation !== null) {
        return validation
      }
    }

    const action: PersonnelActionRecord = {
      id: actionId,
      employeeId: allocatedEmployeeId,
      kind: command.input.kind,
      eventOn: PersonnelActionCompletionAdapter.actionEventOn(command.input),
      recordedAt,
      recordedByAccountId: command.session.accountId,
      requestedByEmployeeId: command.requestedByEmployeeId,
      sourceType: command.sourceApplicationId === null ? "direct" : "application",
      sourceApplicationId: command.sourceApplicationId,
      correctsActionId: command.input.kind === "corrected" ? command.input.correctsActionId : null,
      operationId,
      payloadFingerprint: command.payloadFingerprint,
      summary: projected.summary,
    }

    const persistenceCommand: DirectPersonnelActionCommand = {
      session: command.session,
      employeeId: allocatedEmployeeId,
      input: command.input,
      idempotencyKey: operationId,
      expectedEmployeeRevision: command.expectedEmployeeRevision,
      expectedCompanyRevision: command.expectedCompanyRevision,
      expectedOrganizationRevision: command.expectedOrganizationRevision,
    }

    const persistence: ConfirmedPersonnelAction = {
      command: persistenceCommand,
      action,
      projection: projected,
      scheduleBefore: loadedSchedule,
      businessDate,
      employeeCodes: new Map(
        effectiveReferences.employees.map((employee) => [employee.id, employee.code]),
      ),
      revisions: loadedRevisions,
      prospectiveEmployee:
        command.employeeId === null && command.input.kind === "hire"
          ? { code: command.input.employeeCode, name: command.input.employeeName }
          : undefined,
    }

    return { action, persistence }
  }
}
