import type { Context } from "@open-base/core/lib/database/execution-context"
import { type PersonnelActionPersistenceProps } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/lib/personnel-action-persistence-props"
import {
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyValidationError,
  CompanyForbiddenError,
  CompanyConflictError,
} from "@open-base/core/company/kernel/domain/errors"
import { type PersonnelActionRecord } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/personnel-action.adapter"
import { CompanyPersonnelResourceJournalAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/company-personnel-resource-journal.adapter"
import { personnelActionStatements } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/lib/personnel-action-statements"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { ValidatePersonnelPositionReferenceService } from "@open-base/core/company/personnel/domain/services/validate-personnel-position-reference.service"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { isAuthorizationRejected } from "@open-base/core/system/authorization/interface/operations/utils"
import { isEmploymentEmployerReferenceInvalid } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/lib/is-employment-employer-reference-invalid"
import { isAbortedByGuard } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/lib/is-aborted-by-guard"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import { type ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import { OpenAuthorizedExecution } from "@open-base/core/system/workflow/interface/operations/open-authorized-execution"
import { personnelActionRequests } from "@open-base/core/database/schema/company/personnel/employee-lifecycle"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"

export class PersonnelActionPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    props: PersonnelActionPersistenceProps,
  ): Promise<D1PreparedStatement[] | CompanyOperationError> {
    const prepared = await this.prepareResult(props)

    return prepared instanceof CompanyOperationError ? prepared : prepared.statements
  }

  private async prepareResult(
    props: PersonnelActionPersistenceProps,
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

    const statements = personnelActionStatements.buildPersonnelActionStatements(
      this.c,
      { ...props, action },
      journal.statements,
      journal.assignmentPeriodIds,
      journal.projectedEmploymentIds,
      journal.openingEmploymentStatements,
      journal.identityStatements,
    )

    if (statements instanceof CompanyOperationError) {
      return statements
    }

    if (props.command.expectedCompanyRevision !== undefined) {
      statements.unshift(
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND revision = ${props.command.expectedCompanyRevision}
        ) THEN 1 ELSE json_extract('', '$') END`,
        ),
      )
    }

    return { statements, action }
  }

  private async validatePositionReference(
    props: PersonnelActionPersistenceProps,
  ): Promise<CompanyOperationError | null> {
    const invalid = new ValidatePersonnelPositionReferenceService().validate(props.command)

    if (invalid !== null) {
      return invalid
    }

    const action =
      props.command.input.kind === "corrected"
        ? props.command.input.replacementAction
        : props.command.input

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
    props: PersonnelActionPersistenceProps,
    authorizationAssertions: ReadonlyArray<D1PreparedStatement>,
  ): Promise<PersonnelActionRecord | CompanyOperationError> {
    const prepared = await this.prepareResult(props)

    if (prepared instanceof CompanyOperationError) {
      return prepared
    }

    const statements = prepared.statements
    const action = prepared.action

    statements.unshift(...authorizationAssertions)

    try {
      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        throw new Error("employee lifecycle batch did not succeed")
      }

      return action
    } catch (cause) {
      if (isAuthorizationRejected("human", cause) || isAuthorizationRejected("machine", cause)) {
        return new CompanyForbiddenError("人事発令の権限を確認してください。", "forbidden")
      }

      if (isEmploymentEmployerReferenceInvalid(cause)) {
        return new CompanyValidationError(
          "雇用期間を覆う雇用主法人を確認できません",
          "invalid_employment_employer",
        )
      }

      if (isAbortedByGuard(cause)) {
        return new CompanyConflictError("人事情報が同時に更新されました", "personnel_action_stale")
      }

      return personnelActionStatements.unexpected(cause)
    }
  }

  async executeAuthorized(
    props: Readonly<{
      authorization: ExecutionAuthorizationSnapshot
      proposalDigest: ProposalDigest
      executedAt: Date
      executionGuards: ReadonlyArray<D1PreparedStatement>
      persistence: PersonnelActionPersistenceProps
      request: Readonly<{ id: string; applicationId: number }>
    }>,
  ): Promise<true | CompanyOperationError | Error> {
    const statements = await this.prepare(props.persistence)

    if (statements instanceof CompanyOperationError) {
      return statements
    }

    const executed = await new OpenAuthorizedExecution(this.c).execute({
      authorization: props.authorization,
      proposalDigest: props.proposalDigest,
      executedAt: props.executedAt,
      operationStatements: [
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
    })

    if (isEmploymentEmployerReferenceInvalid(executed)) {
      return new CompanyValidationError(
        "雇用期間を覆う雇用主法人を確認できません",
        "invalid_employment_employer",
      )
    }

    if (executed instanceof Error && isAbortedByGuard(executed)) {
      return new CompanyConflictError(
        "発令内容または承認資格が同時に更新されました",
        "personnel_action_stale",
      )
    }

    return executed
  }
}
