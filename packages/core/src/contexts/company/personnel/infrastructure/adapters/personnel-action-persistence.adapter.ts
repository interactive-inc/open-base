import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyValidationError,
  CompanyForbiddenError,
  CompanyConflictError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyPersonnelResourceJournalAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/company-personnel-resource-journal.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import { PrepareWorkflowExecution } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-execution"
import { PrepareWorkflowGrant } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-grant"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/system/workflow/interface/queries/find-workflow-case"
import { personnelActionRequests } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import type { PersonnelActionRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-record.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelWriteFailureAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-write-failure.adapter"
import { PersonnelActionStatementsAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-statements.adapter"

export class PersonnelActionPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    props: ConfirmedPersonnelAction,
  ): Promise<D1PreparedStatement[] | CompanyOperationError> {
    const prepared = await this.prepareResult(props)

    return prepared instanceof CompanyOperationError ? prepared : prepared.statements
  }

  private async prepareResult(
    props: ConfirmedPersonnelAction,
  ): Promise<
    | Readonly<{ statements: D1PreparedStatement[]; action: PersonnelActionRecord }>
    | CompanyOperationError
  > {
    if (
      props.projection.newEmploymentType === null &&
      props.projection.mutations.some(
        (mutation) => mutation.periodType === "employment" && mutation.before === null,
      )
    ) {
      return new CompanyUnexpectedError("新しい雇用の区分が指定されていません")
    }

    const referenceError = await this.validatePositionReference(props)

    if (referenceError !== null) {
      return referenceError
    }

    const journal = await new CompanyPersonnelResourceJournalAdapter(this.c).prepare(props)

    if (journal instanceof CompanyOperationError) {
      return journal
    }

    const action = { ...props.action, summary: journal.summary }

    const statements = new PersonnelActionStatementsAdapter(this.c).prepare({
      ...props,
      action,
      journal,
    })

    if (statements instanceof CompanyOperationError) {
      return statements
    }

    if (props.command.expectedCompanyRevision !== undefined) {
      statements.unshift(
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM company_organizations WHERE id = ${CompanyOrganizationIdValue.DEFAULT} AND revision = ${props.command.expectedCompanyRevision}
        ) THEN 1 ELSE json_extract('', '$') END`,
        ),
      )
    }

    return { statements, action }
  }

  private async validatePositionReference(
    props: ConfirmedPersonnelAction,
  ): Promise<CompanyOperationError | null> {
    const input = new PersonnelActionInputValue({ action: props.command.input })
    const invalid = input.positionReferenceError(props.command.expectedCompanyRevision)

    if (invalid !== null) {
      return invalid
    }

    const action = input.effective

    if (!("positionReference" in action) || action.positionReference === undefined) {
      return null
    }

    const reference = action.positionReference

    const snapshot = await new ReadCompanyResources(this.c).findMany({
      organizationId: reference.organizationId,
      organizationRevision: reference.organizationRevision,
      effectiveOn: CalendarDateValue.restore(reference.effectiveOn),
      types: ["position"],
      ids: [reference.resourceId],
    })

    if (!snapshot.ok) {
      return new CompanyUnexpectedError("役職の参照根拠を検証できません", { cause: snapshot.cause })
    }

    const position = snapshot.resources[0]

    if (
      snapshot.resources.length !== 1 ||
      position?.revision !== reference.resourceRevision ||
      position.readText("code") !== reference.code ||
      position.readText("officialName") !== action.positionTitle
    ) {
      return new CompanyValidationError("役職の参照根拠が公開履歴と一致しません", "invalid_change")
    }

    return null
  }

  async write(
    props: ConfirmedPersonnelAction,
    authorizationAssertions: ReadonlyArray<D1PreparedStatement>,
  ): Promise<PersonnelActionRecord | CompanyOperationError> {
    const prepared = await this.prepareResult(props)

    if (prepared instanceof CompanyOperationError) {
      return prepared
    }

    prepared.statements.unshift(...authorizationAssertions)

    try {
      const results = await this.c.env.DB.batch(prepared.statements)

      if (
        results.length !== prepared.statements.length ||
        results.some((result) => !result.success)
      ) {
        throw new Error("employee lifecycle batch did not succeed")
      }

      return prepared.action
    } catch (cause) {
      const recheck = new AuthorizationRecheckFailureValue({ cause })
      const failure = new PersonnelWriteFailureAdapter(this.c)

      if (recheck.rejects("human") || recheck.rejects("machine")) {
        return new CompanyForbiddenError("人事発令の権限を確認してください。", "forbidden")
      }

      if (failure.isEmployerReferenceInvalid(cause)) {
        return new CompanyValidationError(
          "雇用期間を覆う雇用主法人を確認できません",
          "invalid_employment_employer",
        )
      }

      if (failure.isConflict(cause)) {
        return new CompanyConflictError("人事情報が同時に更新されました", "personnel_action_stale")
      }

      return cause instanceof CompanyOperationError
        ? cause
        : new CompanyUnexpectedError("人事発令の確定に失敗しました", { cause })
    }
  }

  async executeAuthorized(
    props: Readonly<{
      caseId: string
      operationKey: string
      accountId: string
      executedAt: Date
      executionGuards: ReadonlyArray<D1PreparedStatement>
      persistence: ConfirmedPersonnelAction
      request: Readonly<{ id: string; applicationId: number }>
    }>,
  ): Promise<true | CompanyOperationError | Error> {
    const statements = await this.prepare(props.persistence)

    if (statements instanceof CompanyOperationError) {
      return statements
    }

    const workflowCase = await new FindWorkflowCase(this.c).execute({ caseId: props.caseId })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new CompanyUnexpectedError("人事変更申請のSystem証跡が不正です", {
        cause: workflowCase,
      })
    }

    const granted = new PrepareWorkflowGrant(this.c).execute({
      workflowCase,
      operationKey: props.operationKey,
      grantedToAccountId: props.accountId,
      grantedAt: props.executedAt,
      expiresAt: new Date(props.executedAt.getTime() + 5 * 60 * 1_000),
    })

    const used =
      granted instanceof Error
        ? granted
        : new PrepareWorkflowExecution(this.c).execute({
            workflowCase: granted.workflowCase,
            operationKey: props.operationKey,
            accountId: props.accountId,
            executedAt: props.executedAt,
          })

    if (used instanceof Error) {
      return used
    }

    // 承認の証拠は承認済みの案件を見て確かめるので、案件を実行済みにするのは最後にする。
    const executed = await new SaveWorkflowCase(this.c).execute({
      before: [
        ...props.executionGuards,
        ...statements,
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE ${personnelActionRequests}
             SET applied_action_id = ${props.persistence.action.id}, target_employee_id = ${props.persistence.action.employeeId}
             WHERE id = ${props.request.id} AND application_id = ${props.request.applicationId}
               AND applied_action_id IS NULL AND withdrawn_at IS NULL`,
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      ],
      statements: used.statements,
    })

    const failure = new PersonnelWriteFailureAdapter(this.c)

    if (failure.isEmployerReferenceInvalid(executed)) {
      return new CompanyValidationError(
        "雇用期間を覆う雇用主法人を確認できません",
        "invalid_employment_employer",
      )
    }

    if (failure.isConflict(executed)) {
      return new CompanyConflictError(
        "発令内容または承認資格が同時に更新されました",
        "personnel_action_stale",
      )
    }

    return executed
  }
}
