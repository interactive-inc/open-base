import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { FingerprintPersonnelActionRequestService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action-request.service"
import { FingerprintPersonnelActionService } from "@open-base/core/company/personnel/domain/services/fingerprint-personnel-action.service"
import type { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import type { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import type { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/revalidate-personnel-action-execution.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyNotFoundError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"

type Deps = Readonly<{
  actions: PersonnelActionAdapter
  execution: RevalidatePersonnelActionExecutionAdapter
  completion: PersonnelActionCompletionAdapter
  persistence: PersonnelActionPersistenceAdapter
}>

type Props = Readonly<{
  /** 主体が読める申請。見つからなければ null。 */
  request: PersonnelActionRequestRecord | null
  session: CompanyPersonnelSession
  /** 今有効と確かめた、実行者のアカウント。 */
  accountId: AccountIdValue["value"]
  completedAt: Date
}>

/** 承認済みの人事変更申請を実行する。 */
export class CompleteApprovedPersonnelActionRequest {
  private static readonly operationKey = "company.personnel-action.apply"

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Readonly<{ actionId: string }> | CompanyOperationError> {
    if (props.request === null) {
      return new CompanyNotFoundError(
        "人事変更申請が見つかりません",
        "personnel_action_request_not_found",
      )
    }

    if (props.request.status !== "approved" || props.request.withdrawnAt !== null) {
      return new CompanyConflictError("人事変更申請は実行できません", "already_decided")
    }

    if (props.request.appliedActionId !== null) {
      return { actionId: props.request.appliedActionId }
    }

    const employee =
      props.request.targetEmployeeId ?? (`prospective:${props.request.targetEmployeeCode}` as const)

    const requested = await new FingerprintPersonnelActionRequestService().fingerprint({
      employeeId: employee,
      action: props.request.action,
      expectedCompanyRevision: props.request.baseCompanyRevision,
    })

    if (requested !== props.request.payloadFingerprint) {
      return new CompanyConflictError("申請内容の整合性を確認できません", "idempotency_conflict")
    }

    const executionGuards = await this.deps.execution.prepare({
      request: props.request,
      session: props.session,
      executedAt: props.completedAt,
    })

    if (executionGuards instanceof CompanyOperationError) {
      return executionGuards
    }

    const prepared = await this.deps.completion.prepare({
      session: props.session,
      employeeId: props.request.targetEmployeeId,
      input: props.request.action,
      sourceApplicationId: props.request.applicationId,
      requestedByEmployeeId: props.request.requestedByEmployeeId,
      expectedEmployeeRevision: props.request.baseEmployeeRevision,
      expectedOrganizationRevision: props.request.baseOrganizationRevision,
      expectedCompanyRevision: props.request.baseCompanyRevision ?? undefined,
      payloadFingerprint: await new FingerprintPersonnelActionService().fingerprint({
        employee,
        action: props.request.action,
        expected: {
          company: props.request.baseCompanyRevision ?? undefined,
          employee: props.request.baseEmployeeRevision,
          organization: props.request.baseOrganizationRevision,
        },
      }),
    })

    if (prepared instanceof CompanyOperationError) {
      return prepared
    }

    const executed = await this.deps.persistence.executeAuthorized({
      caseId: props.request.systemCaseId,
      operationKey: CompleteApprovedPersonnelActionRequest.operationKey,
      accountId: props.accountId,
      executedAt: props.completedAt,
      executionGuards,
      persistence: prepared.persistence,
      request: { id: props.request.id, applicationId: props.request.applicationId },
    })

    if (executed instanceof Error) {
      // 同時の実行が先に確定していれば、その発令を返す。
      const raced = await this.deps.actions.findByOperationId(prepared.action.operationId)

      if (
        !(raced instanceof CompanyOperationError) &&
        raced !== null &&
        raced.sourceApplicationId === props.request.applicationId
      ) {
        return { actionId: raced.id }
      }

      if (executed instanceof CompanyOperationError) {
        return executed
      }

      return new CompanyUnexpectedError("承認済み人事変更を実行できません", { cause: executed })
    }

    return { actionId: prepared.action.id }
  }
}
