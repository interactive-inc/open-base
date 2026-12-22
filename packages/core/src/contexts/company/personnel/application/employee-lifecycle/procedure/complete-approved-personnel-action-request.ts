import type { FindPersonnelActionRequestAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/find-personnel-action-request.adapter"
import type { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-completion.adapter"
import type { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action-persistence.adapter"
import type { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/revalidate-personnel-action-execution.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { restoreExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import type { ResolveActiveSystemAccountId } from "@open-base/core/company/profile/interface/operations/resolve-active-system-account-id"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import {
  CompanyOperationError,
  CompanyConflictError,
  CompanyNotFoundError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { proposalDigestSchema } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import { systemCaseIdSchema } from "@open-base/core/system/workflow/lib/cases/system-case"

type Deps = Readonly<{
  requests: FindPersonnelActionRequestAdapter
  execution: RevalidatePersonnelActionExecutionAdapter
  completion: PersonnelActionCompletionAdapter
  accounts: ResolveActiveSystemAccountId
  persistence: PersonnelActionPersistenceAdapter
}>

type Props = Readonly<{
  applicationId: number
  session: CompanyPersonnelSession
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
    const request = await this.deps.requests.findPersonnelActionRequest(props.session, {
      applicationId: props.applicationId,
    })

    if (request instanceof CompanyOperationError) {
      return request
    }

    if (request === null) {
      return new CompanyNotFoundError(
        "人事変更申請が見つかりません",
        "personnel_action_request_not_found",
      )
    }

    if (request.status !== "approved" || request.withdrawnAt !== null) {
      return new CompanyConflictError("人事変更申請は実行できません", "already_decided")
    }

    if (request.appliedActionId !== null) {
      return { actionId: request.appliedActionId }
    }

    const executionGuards = await this.deps.execution.prepare({
      request,
      session: props.session,
      executedAt: props.completedAt,
    })

    if (executionGuards instanceof CompanyOperationError) {
      return executionGuards
    }

    const prepared = await this.deps.completion.prepare({
      session: props.session,
      employeeId: request.targetEmployeeId,
      input: request.action,
      sourceApplicationId: request.applicationId,
      requestedByEmployeeId: request.requestedByEmployeeId,
      expectedEmployeeRevision: request.baseEmployeeRevision,
      expectedOrganizationRevision: request.baseOrganizationRevision,
      expectedCompanyRevision: request.baseCompanyRevision ?? undefined,
      expectedPayloadFingerprint: request.payloadFingerprint,
    })

    if (prepared instanceof CompanyOperationError) {
      return prepared
    }

    const accountId = await this.deps.accounts.execute({ accountIdInput: props.session.accountId })

    if (accountId instanceof Error) {
      return new CompanyUnexpectedError("実行者のSystemアカウントを解決できません", {
        cause: accountId,
      })
    }

    const caseId = systemCaseIdSchema.safeParse(request.systemCaseId)
    const digest = proposalDigestSchema.safeParse(request.proposalDigest)

    if (!caseId.success || !digest.success) {
      return new CompanyUnexpectedError("人事変更申請のSystem証跡が不正です")
    }

    const authorization = restoreExecutionAuthorizationSnapshot({
      id: this.c.var.uuid(),
      caseId: caseId.data,
      operationKey: CompleteApprovedPersonnelActionRequest.operationKey,
      proposalDigest: digest.data,
      grantedToAccountId: accountId,
      grantedAt: props.completedAt,
      expiresAt: new Date(props.completedAt.getTime() + 5 * 60 * 1_000),
      usedAt: null,
    })

    if (authorization instanceof Error) {
      return new CompanyUnexpectedError("System実行許可を作成できません", { cause: authorization })
    }

    const executed = await this.deps.persistence.executeAuthorized({
      authorization,
      proposalDigest: digest.data,
      executedAt: props.completedAt,
      executionGuards,
      persistence: prepared.persistence,
      request: { id: request.id, applicationId: request.applicationId },
    })

    if (executed instanceof Error) {
      const replay = await this.deps.requests.findPersonnelActionRequest(props.session, {
        applicationId: props.applicationId,
      })

      if (
        !(replay instanceof CompanyOperationError) &&
        replay !== null &&
        replay.appliedActionId !== null
      ) {
        return { actionId: replay.appliedActionId }
      }

      if (executed instanceof CompanyOperationError) {
        return executed
      }

      return new CompanyUnexpectedError("承認済み人事変更を実行できません", { cause: executed })
    }

    return { actionId: prepared.action.id }
  }
}
