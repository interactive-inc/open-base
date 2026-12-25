import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { PrepareProcedureStart } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-start"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { isUniqueConstraintError } from "@open-base/core/lib/d1/is-unique-constraint-error"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { ApplicationError, ConflictError, UnexpectedError } from "@open-base/core/lib/errors"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"

/** 本人の申請を会社の手続きに沿って出し、保存した版を返す。 */
export async function startSystemApplication(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    applicantId: EmployeeId
    procedureKey: string
    /** 呼ぶ入口が承認の後に行う操作。普通の申請では null。 */
    completionOperationKey: string | null
    payload: unknown
    createdAt: Date
    /** 新しい申請の系列。再送を見分けるときに渡し、省くと採番する。 */
    seriesId?: string
    /** 直して出し直す前の版の案件。新しく出すときは省く。 */
    previousCaseId?: string
    startGuards?: ReadonlyArray<D1PreparedStatement>
  }>,
): Promise<SystemProposalView | ApplicationError> {
  const session = c.var.session
  if (session === null) {
    return new UnexpectedError("authenticated session is missing")
  }
  const accountId = await new RequireActiveAccount(c).execute({ accountId: session.accountId })
  if (accountId instanceof Error) {
    return new UnexpectedError("failed to resolve canonical applicant", { cause: accountId })
  }
  const started = await new PrepareProcedureStart(c).execute({
    procedureKey: input.procedureKey,
    completionOperationKey: input.completionOperationKey,
    body: input.payload,
    subject: null,
    seriesId: input.seriesId ?? null,
    previousCaseId: input.previousCaseId ?? null,
    applicant: { accountId, employeeId: input.applicantId },
    authoritySubject: null,
    startedAt: input.createdAt,
  })
  if (started instanceof ApplicationError) {
    return started
  }
  const saved = await new SaveWorkflowCase(c).execute({
    before: [...(input.startGuards ?? []), ...started.guards],
    statements: started.statements,
  })
  if (saved instanceof Error) {
    if (saved instanceof ConflictError || isAbortedByGuard(saved)) {
      return new ConflictError("Company authority changed during submission", "authority_changed", {
        cause: saved,
      })
    }
    if (isUniqueConstraintError(saved)) {
      return new ConflictError("application was submitted concurrently", "application_conflict", {
        cause: saved,
      })
    }
    return new UnexpectedError("failed to start System procedure", { cause: saved })
  }
  const proposal = await systemProposalQuery(c).findBySeriesVersion({
    seriesId: started.workflowCase.proposal.seriesId,
    version: started.workflowCase.proposal.version,
    creatorAccountId: accountId,
  })
  return proposal instanceof Error || proposal === null
    ? new UnexpectedError("failed to read submitted System proposal", { cause: proposal })
    : proposal
}
