import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { PersonnelActionProjection } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import type { DirectPersonnelActionCommand } from "@open-base/core/company/personnel/domain/values/direct-personnel-action-command.value"
import type { PersonnelActionSummary } from "@open-base/core/company/personnel/lib/personnel-action-summary"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { PersonnelActionKind } from "@open-base/core/company/employment/lib/personnel-action-kind"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import type { ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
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

type Input = Readonly<{
  request: PersonnelActionRequestRecord
  session: CompanyPersonnelSession
  executedAt: Date
}>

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

type PreparedPersonnelActionCompletion = {
  action: PersonnelActionRecord
  persistence: PersonnelActionPersistenceProps
}

type Deps<Effect> = Readonly<{
  requests: Readonly<{
    findPersonnelActionRequest: (
      session: CompanyPersonnelSession,
      selector: Readonly<
        | {
            id: string
          }
        | {
            applicationId: number
          }
      >,
    ) => Promise<PersonnelActionRequestRecord | null | CompanyOperationError>
  }>
  execution: Readonly<{
    prepare: (input: Input) => Promise<ReadonlyArray<Effect> | CompanyOperationError>
  }>
  completion: Readonly<{
    prepare: (command: {
      session: CompanyPersonnelSession
      employeeId: EmployeeId | null
      input: PersonnelActionInput
      sourceApplicationId: number | null
      idempotencyKey?: string
      requestedByEmployeeId: EmployeeId
      expectedCompanyRevision?: number
      expectedEmployeeRevision: number
      expectedOrganizationRevision: number | null
      expectedPayloadFingerprint: string
    }) => Promise<PreparedPersonnelActionCompletion | CompanyOperationError>
  }>
  accounts: ResolveActiveSystemAccountId
  persistence: Readonly<{
    executeAuthorized: (
      props: Readonly<{
        authorization: ExecutionAuthorizationSnapshot
        proposalDigest: ProposalDigest
        executedAt: Date
        executionGuards: ReadonlyArray<Effect>
        persistence: PersonnelActionPersistenceProps
        request: Readonly<{
          id: string
          applicationId: number
        }>
      }>,
    ) => Promise<true | CompanyOperationError | Error>
  }>
}>

type Props = Readonly<{
  applicationId: number
  session: CompanyPersonnelSession
  completedAt: Date
}>

/** 承認済みの人事変更申請を実行する。 */
export class CompleteApprovedPersonnelActionRequest<Effect> {
  private static readonly operationKey = "company.personnel-action.apply"

  constructor(
    private readonly c: Context,
    private readonly deps: Deps<Effect>,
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
