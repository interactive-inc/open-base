import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import type { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"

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
      employmentType: EmploymentTypeValue["type"]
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
      employmentType: EmploymentTypeValue["type"]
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
  actions: PersonnelActionAdapter
  completion: PersonnelActionCompletionAdapter
  persistence: PersonnelActionPersistenceAdapter
}>

/** 保存と同じバッチの先頭で権限を確かめ直す文。中身は保存する側だけが知る。 */
type AuthorizationAssertions = Parameters<PersonnelActionPersistenceAdapter["write"]>[1]

type Execution = {
  session: CompanyPersonnelSession
  employeeId: EmployeeId
  idempotencyKey: string
  expectedCompanyRevision?: number
  expectedEmployeeRevision: number
  expectedOrganizationRevision: number | null
  authorizationAssertions: AuthorizationAssertions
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
        employmentType: EmploymentTypeValue["type"] | null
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

  /** 古い版の判定を必要としない失敗。入力、権限、冪等キーの誤りは版の再確認で結果が変わらない。 */
  private static readonly finalRejectionCodes: ReadonlySet<string> = new Set([
    "personnel_action_stale",
    "personnel_action_invalid_revision",
    "idempotency_conflict",
  ])

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<{ action: PersonnelActionRecord; replayed: boolean } | CompanyOperationError> {
    if (!props.session.hasPermission("employee:lifecycle:apply")) {
      return new CompanyForbiddenError("人事発令を確定する権限がありません", "forbidden")
    }

    if (!ApplyDirectPersonnelAction.idempotencyKeySchema.safeParse(props.idempotencyKey).success) {
      return new CompanyValidationError(
        "人事発令の競合制御入力が不正です",
        "personnel_action_invalid_revision",
      )
    }

    const input = omitKeys(props, [
      "session",
      "employeeId",
      "idempotencyKey",
      "expectedCompanyRevision",
      "expectedEmployeeRevision",
      "expectedOrganizationRevision",
      "authorizationAssertions",
    ])

    const fingerprint = await new FingerprintPersonnelActionService().fingerprint({
      employee: props.employeeId,
      action: input,
      expected: {
        company: props.expectedCompanyRevision,
        employee: props.expectedEmployeeRevision,
        organization: props.expectedOrganizationRevision,
      },
    })

    const completed = await this.findCompleted(props, fingerprint)

    if (completed !== null) {
      return completed
    }

    const prepared = await this.deps.completion.prepare({
      session: props.session,
      employeeId: props.employeeId,
      input,
      sourceApplicationId: null,
      idempotencyKey: props.idempotencyKey,
      requestedByEmployeeId: props.session.employeeId,
      expectedCompanyRevision: props.expectedCompanyRevision,
      expectedEmployeeRevision: props.expectedEmployeeRevision,
      expectedOrganizationRevision: props.expectedOrganizationRevision,
      payloadFingerprint: fingerprint,
    })

    if (prepared instanceof CompanyOperationError) {
      return (await this.findRaced(props, fingerprint)) ?? this.explainRejection(props, prepared)
    }

    const written = await this.deps.persistence.write(
      prepared.persistence,
      props.authorizationAssertions,
    )

    if (written instanceof CompanyOperationError) {
      return (await this.findRaced(props, fingerprint)) ?? this.explainRejection(props, written)
    }

    return { action: written, replayed: false }
  }

  /**
   * 呼出し側が確認した後に同じ従業員の人事情報が確定すると、発令の読取や投影は確認していない状態に
   * 対する検証になり、不正な遷移や投影の不一致として失敗する。確認した版が古い発令として返し、
   * 呼出し側に再確認させる。版が変わっていなければ、検証の結果をそのまま返す。
   */
  private async explainRejection(
    props: Props,
    rejection: CompanyOperationError,
  ): Promise<CompanyOperationError> {
    if (
      !(
        rejection instanceof CompanyValidationError ||
        rejection instanceof CompanyConflictError ||
        rejection instanceof CompanyUnavailableError
      ) ||
      ApplyDirectPersonnelAction.finalRejectionCodes.has(rejection.code)
    ) {
      return rejection
    }

    const revision = await this.deps.completion.readEmployeeRevision(props.employeeId)

    return revision instanceof CompanyOperationError || revision === props.expectedEmployeeRevision
      ? rejection
      : new CompanyConflictError("従業員の人事情報が更新されています", "personnel_action_stale", {
          cause: rejection,
        })
  }

  /** 準備や保存の間に同じ冪等キーの発令が先に確定していれば、その結果を返す。読めなければ元の失敗に任せる。 */
  private async findRaced(props: Props, fingerprint: string) {
    const existing = await this.deps.actions.findByOperationId(props.idempotencyKey)

    return existing === null || existing instanceof CompanyOperationError
      ? null
      : this.classifyReplay(existing, props, fingerprint)
  }

  private async findCompleted(props: Props, fingerprint: string) {
    const existing = await this.deps.actions.findByOperationId(props.idempotencyKey)

    return existing === null || existing instanceof CompanyOperationError
      ? existing
      : this.classifyReplay(existing, props, fingerprint)
  }

  private classifyReplay(
    existing: PersonnelActionRecord,
    props: Props,
    fingerprint: string,
  ): { action: PersonnelActionRecord; replayed: true } | CompanyOperationError {
    if (
      existing.employeeId !== props.employeeId ||
      existing.recordedByAccountId !== props.session.accountId ||
      existing.requestedByEmployeeId !== props.session.employeeId ||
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
}
