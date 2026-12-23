import { ProcedureInputSchemaValue } from "@open-base/core/system/workflow/domain/values/procedure-input-schema.value"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { resolveActiveCompanyAccountParticipant } from "@/api/http/accounts/resolve-active-company-account-participant"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { isUniqueConstraintError } from "@open-base/core/lib/d1/is-unique-constraint-error"
import type { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { StartSystemProcedure } from "@open-base/core/system/workflow/interface/operations/start-system-procedure"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
import { toProcedureApplicant } from "@/api/http/application-requests/to-procedure-applicant"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"

type SystemApplicationResult = Readonly<{
  proposal: SystemProposalView
  applicantName: string
  approverRoles: ReadonlyArray<string>
}>

export async function startSystemApplication(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    applicantId: EmployeeId
    schema: unknown
    policy: CompanyProcedureDecisionValue
    procedureKey: string
    procedureRevision: number
    payload: unknown
    createdAt: Date
    seriesId: string
    version: number
    supersedesProposalId: string | null
    /** System operationが検査・固定した本文。templateの入力schemaでは検査しない。 */
    systemBody?: true
    startGuards?: ReadonlyArray<D1PreparedStatement>
  }>,
): Promise<SystemApplicationResult | ApplicationError> {
  const payload =
    input.systemBody === true ? input.payload : toTemplatePayload(input.schema, input.payload)
  if (payload instanceof Error) {
    return new UnprocessableError("payload does not match template schema", "invalid_payload", {
      cause: payload,
    })
  }
  const applicant = await new CompanyEmployeeDirectory(c).findById(input.applicantId)
  if (applicant instanceof Error) {
    return new UnexpectedError("failed to find applicant", { cause: applicant })
  }
  if (applicant === null) {
    return new UnexpectedError("applicant not found")
  }
  const session = c.var.session
  if (session === null) {
    return new UnexpectedError("authenticated session is missing")
  }
  const accountId = await new RequireActiveAccount(c).execute({ accountId: session.accountId })
  if (accountId instanceof Error) {
    return new UnexpectedError("failed to resolve canonical applicant", { cause: accountId })
  }
  const participant = await resolveActiveCompanyAccountParticipant(c, accountId)
  if (participant instanceof Error) {
    return new UnexpectedError("failed to resolve Company applicant", { cause: participant })
  }
  if (participant === null || participant.employeeId !== input.applicantId) {
    return new ForbiddenError("cannot submit as another employee", "forbidden")
  }
  const resolvedTask = await new ResolveCompanyProcedureTask(c).resolveCompanyProcedureTask({
    policy: input.policy,
    payload,
    applicant: toProcedureApplicant(applicant),
    activatedAt: input.createdAt,
    afterTaskKey: null,
  })
  if (resolvedTask instanceof Error || resolvedTask === null) {
    return new UnprocessableError(
      "application workflow has no eligible decision step",
      "workflow_unresolvable",
      { cause: resolvedTask instanceof Error ? resolvedTask : undefined },
    )
  }
  const started = await new StartSystemProcedure(c, {
    writer: new SystemWorkflow(c).withGuards({
      startGuards: [...(input.startGuards ?? []), ...resolvedTask.guards],
    }),
  }).execute({
    seriesId: input.seriesId,
    version: input.version,
    procedureKey: input.procedureKey,
    procedureRevision: input.procedureRevision,
    body: payload,
    createdByAccountId: accountId,
    supersedesProposalId: input.supersedesProposalId,
    createdAt: input.createdAt,
    firstTask: resolvedTask.task,
  })
  if (started instanceof Error) {
    if (isAbortedByGuard(started)) {
      return new ConflictError("Company authority changed during submission", "authority_changed")
    }
    if (isUniqueConstraintError(started)) {
      return new ConflictError("application was submitted concurrently", "application_conflict", {
        cause: started,
      })
    }
    return new UnexpectedError("failed to start System procedure", { cause: started })
  }
  const proposal = await systemProposalQuery(c).findByNumber(started.number)
  if (proposal instanceof Error || proposal === null) {
    return new UnexpectedError("failed to read submitted System proposal", {
      cause: proposal instanceof Error ? proposal : undefined,
    })
  }

  return {
    proposal,
    applicantName: applicant.officialName,
    approverRoles: input.policy.approverRoles,
  }
}

/** 利用者が入力した本文を、手続きの入力schemaに合わせて検査する。 */
function toTemplatePayload(schema: unknown, payload: unknown) {
  const inputSchema = ProcedureInputSchemaValue.create(schema)
  return inputSchema instanceof Error ? inputSchema : inputSchema.normalize(payload)
}
