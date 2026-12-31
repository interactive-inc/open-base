import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import { ProjectPersonnelActionService } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"
import { EmployeeLedgerAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-ledger.adapter"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelWriteFailureAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-write-failure.adapter"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { NewEmployeeResourcesService } from "@open-base/core/company/workforce/domain/services/new-employee-resources.service"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"

type Props = Readonly<{
  session: CompanyPersonnelSession
  /** 入社ではまだ従業員がいないので null。 */
  employeeId: EmployeeId | null
  /** 入社と同時に作るAccount。 */
  account?: Readonly<{ id: string; email: string }>
  input: PersonnelActionInputValue["action"]
  sourceApplicationId: number | null
  idempotencyKey?: string
  requestedByEmployeeId: EmployeeId
  expectedCompanyRevision?: number
  expectedEmployeeRevision: number
  expectedOrganizationRevision: number | null
  payloadFingerprint: string
}>

/** 直接の発令、入社、承認済みの申請のどれについても、従業員の台帳に発令を当てて確かめ、保存する形を準備する。 */
export class PersonnelActionCompletionAdapter {
  private static readonly revisionsSchema = z.object({
    expectedCompanyRevision: z.number().int().nonnegative().optional(),
    expectedEmployeeRevision: z.number().int().nonnegative(),
    expectedOrganizationRevision: z.number().int().nonnegative().nullable(),
  })

  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(props: Props): Promise<ConfirmedPersonnelAction | CompanyOperationError> {
    if (!PersonnelActionCompletionAdapter.revisionsSchema.safeParse(props).success) {
      return new CompanyValidationError(
        "人事発令の競合制御入力が不正です",
        "personnel_action_invalid_revision",
      )
    }

    const input = new PersonnelActionInputValue({ action: props.input })
    const invalid = input.positionReferenceError(props.expectedCompanyRevision)

    if (invalid !== null) {
      return invalid
    }

    const operationId =
      props.sourceApplicationId === null
        ? props.idempotencyKey
        : `application:${props.sourceApplicationId}`

    if (operationId === undefined) {
      return new CompanyValidationError("冪等キーが必要です", "idempotency_key_required")
    }

    const existing = await new PersonnelActionAdapter(this.c).findByOperationId(operationId)

    if (existing instanceof CompanyOperationError) {
      return existing
    }

    if (existing !== null) {
      return new CompanyConflictError("申請はすでに人事発令へ反映されています", "already_decided")
    }

    const now = this.c.var.now().toISOString()

    const businessDate = new ResolveCompanyBusinessDateService().resolve({
      now,
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (businessDate instanceof Error) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_timezone_unavailable",
        { cause: businessDate },
      )
    }

    const employeeId = props.employeeId ?? WorkforceIdValue.restore("employee", this.c.var.uuid())

    const employees = new EmployeeLedgerAdapter(this.c)
    const ledger = await employees.read({ employeeId, on: businessDate })

    if (ledger instanceof CompanyOperationError) {
      return ledger
    }

    if (ledger.revisions.employeeRevision !== props.expectedEmployeeRevision) {
      return this.stale("従業員の人事情報が更新されています")
    }

    // 直接の発令の版、申請時の指紋、役職の参照根拠は変更しない。
    const recheck =
      props.sourceApplicationId !== null &&
      props.expectedCompanyRevision !== undefined &&
      props.expectedCompanyRevision < ledger.revisions.companyRevision

    if (props.sourceApplicationId !== null && props.expectedCompanyRevision !== undefined) {
      if (props.expectedCompanyRevision > ledger.revisions.companyRevision) {
        return this.stale("会社の版が一致しません")
      }

      if (recheck) {
        const managerCode =
          "managerEmployeeCode" in input.effective
            ? (input.effective.managerEmployeeCode ?? null)
            : null

        const manager = ledger.references.findEmployeeId(managerCode)

        if (
          manager instanceof Error ||
          (await employees.referencesChanged({
            base: props.expectedCompanyRevision,
            current: ledger.revisions.companyRevision,
            employeeId,
            employeeCode: input.effective.employeeCode,
            managerCode,
            managerId: manager,
            departmentCode:
              "departmentCode" in input.effective ? (input.effective.departmentCode ?? null) : null,
            positionId:
              "positionReference" in input.effective
                ? (input.effective.positionReference?.resourceId ?? null)
                : null,
          }))
        ) {
          return this.stale("発令が参照する記録が更新されています")
        }
      }
    }

    const references =
      props.employeeId === null && props.input.kind === "hire"
        ? ledger.references.withEmployee({ id: employeeId, code: props.input.employeeCode })
        : ledger.references

    if (references.codeOf(employeeId) !== input.effective.employeeCode) {
      return new CompanyValidationError("対象従業員が一致しません", "personnel_action_invalid")
    }

    const correctedActionIds =
      props.input.kind === "corrected"
        ? await this.corrected(props.input.correctsActionId, ledger.history)
        : []

    if (correctedActionIds instanceof CompanyOperationError) {
      return correctedActionIds
    }

    const actionId = this.c.var.uuid()

    const projection = new ProjectPersonnelActionService().project({
      actionId,
      input,
      correctedActionIds,
      history: ledger.history,
      references,
    })

    if (projection instanceof CompanyOperationError) {
      return projection
    }

    const action: PersonnelActionRecord = {
      id: actionId,
      employeeId,
      kind: props.input.kind,
      eventOn: props.input.kind === "retired" ? props.input.retirementOn : props.input.eventOn,
      recordedAt: Math.floor(Date.parse(now) / 1_000),
      recordedByAccountId: props.session.accountId,
      requestedByEmployeeId: props.requestedByEmployeeId,
      sourceType: props.sourceApplicationId === null ? "direct" : "application",
      sourceApplicationId: props.sourceApplicationId,
      correctsActionId: props.input.kind === "corrected" ? props.input.correctsActionId : null,
      operationId,
      payloadFingerprint: props.payloadFingerprint,
      summary: projection.summary,
    }

    const change = this.toChange({
      action,
      actorAccountId: props.session.accountId,
      expectedRevision: ledger.revisions.companyRevision,
      resources: [
        ...this.newEmployeeResources(props, employeeId, businessDate),
        ...projection.after.changes,
      ],
    })

    if (change instanceof CompanyOperationError) {
      return change
    }

    if (
      !recheck &&
      change?.affectsOrganization === true &&
      props.expectedOrganizationRevision !== ledger.revisions.organizationRevision
    ) {
      return this.stale("組織情報が更新されています")
    }

    // 保存する時にも同じ確かめが走る。入口が承認を挟む前に、保存できない発令をここで断る。
    const journal =
      change === null ? null : await new CompanyResourceJournal(this.c).prepare(change)

    return journal instanceof Error
      ? new PersonnelWriteFailureAdapter(this.c).refusal(journal)
      : {
          command: {
            session: props.session,
            employeeId,
            input: props.input,
            idempotencyKey: operationId,
            expectedEmployeeRevision: props.expectedEmployeeRevision,
            expectedCompanyRevision: props.expectedCompanyRevision,
            expectedOrganizationRevision: props.expectedOrganizationRevision,
          },
          action,
          projection,
          references,
          businessDate,
          revisions: ledger.revisions,
          change,
        }
  }

  /**
   * 訂正のために、台帳の版を外す発令。訂正の訂正では、前の訂正だけを外すと誤っていた最初の発令が戻るので、最初までの全て。
   * どれも台帳に版を残していなければ、戻す期間が分からない。雇用の無い初期状態だけは戻す期間が無い。
   */
  private async corrected(
    actionId: string,
    history: EmployeeHistoryEntity,
  ): Promise<ReadonlyArray<string> | CompanyOperationError> {
    const actions = new PersonnelActionAdapter(this.c)
    const originals = await actions.listCorrected(actionId)

    if (originals instanceof CompanyOperationError) {
      return originals
    }

    if (
      !originals.some(
        (action) =>
          action.employeeId === history.employeeId &&
          (action.kind === "initial_state" || history.isChangedBy(action.id)),
      )
    ) {
      return new CompanyConflictError(
        "訂正対象の人事発令が見つかりません",
        "personnel_action_unavailable",
      )
    }

    const isCorrected = await actions.hasCorrection(actionId)

    if (isCorrected instanceof CompanyOperationError) {
      return isCorrected
    }

    return isCorrected
      ? new CompanyConflictError(
          "この発令は既に訂正されています",
          "personnel_action_already_corrected",
        )
      : originals.map((action) => action.id)
  }

  private newEmployeeResources(
    props: Props,
    employeeId: EmployeeId,
    businessDate: CalendarDate,
  ): ReadonlyArray<CompanyResourceDraft> {
    if (props.employeeId !== null || props.input.kind !== "hire") {
      return []
    }

    return new NewEmployeeResourcesService().create({
      employeeId,
      officialName: props.input.employeeName,
      employeeCode: props.input.employeeCode,
      email: props.account?.email ?? null,
      startsOn: props.input.eventOn,
      account:
        props.account === undefined
          ? null
          : {
              id: props.account.id,
              // 入社日が先でも後でも、Accountは入社と登録の遅い方の日から使える。
              startsOn: businessDate < props.input.eventOn ? props.input.eventOn : businessDate,
            },
    })
  }

  private toChange(
    props: Readonly<{
      action: PersonnelActionRecord
      actorAccountId: string
      expectedRevision: number
      resources: ReadonlyArray<CompanyResourceDraft>
    }>,
  ): CompanyChangeValue | null | CompanyOperationError {
    if (props.resources.length === 0) {
      return null
    }

    const change = CompanyChangeValue.createHistoryBatch({
      commandId: `lifecycle:${props.action.id}:0`,
      expectedRevision: props.expectedRevision,
      actorAccountId: props.actorAccountId,
      reason: `personnel_action:${props.action.kind}:${props.action.id}`,
      recordedAt: props.action.recordedAt * 1_000,
      resources: props.resources,
    })

    return change instanceof Error
      ? new CompanyUnexpectedError("人事発令の変更を作れません", { cause: change })
      : change
  }

  private stale(message: string): CompanyConflictError {
    return new CompanyConflictError(message, "personnel_action_stale")
  }
}
