import type { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyOperationError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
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

/** 確かめた結果。同じ冪等キーで確定した発令があればそれを返し、無ければ確定に要る内容を返す。 */
type Prepared =
  | Readonly<{ replayed: true; action: PersonnelActionRecord }>
  | Readonly<{ replayed: false; confirmed: ConfirmedPersonnelAction }>

/**
 * 直接の人事発令を確かめる。何も書かず、確定に要る内容をまとめて返す。確定は `ApplyDirectPersonnelAction` が行うので、
 * 入口はその間に承認を挟める。確かめた後に人事情報が変わっていれば、確定が断る。
 */
export class PrepareDirectPersonnelAction {
  private static readonly idempotencyKeySchema = z.string().min(1).max(200)

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Prepared | CompanyOperationError> {
    if (!props.session.hasPermission("employee:lifecycle:apply")) {
      return new CompanyForbiddenError("人事発令を確定する権限がありません", "forbidden")
    }

    if (
      !PrepareDirectPersonnelAction.idempotencyKeySchema.safeParse(props.idempotencyKey).success
    ) {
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

    return prepared instanceof CompanyOperationError
      ? this.deps.completion.explainRejection({
          employeeId: props.employeeId,
          expectedEmployeeRevision: props.expectedEmployeeRevision,
          rejection: prepared,
        })
      : { replayed: false, confirmed: prepared.persistence }
  }

  /** 同じ冪等キーで確定した発令があれば、同じ要求の再送かを確かめて返す。 */
  private async findCompleted(
    props: Props,
    fingerprint: string,
  ): Promise<Prepared | CompanyOperationError | null> {
    const existing = await this.deps.actions.findByOperationId(props.idempotencyKey)

    if (existing === null || existing instanceof CompanyOperationError) {
      return existing
    }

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

    return { replayed: true, action: existing }
  }
}
