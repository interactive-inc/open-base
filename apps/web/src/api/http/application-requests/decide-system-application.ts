import { RecordApplicationDecision } from "@open-base/core/company/procedure/application/record-application-decision"
import { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyNotFoundError,
  CompanyOperationError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { ReadPersonnelActionAuthoritySubject } from "@open-base/core/company/personnel/interface/queries/read-personnel-action-authority-subject"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
  UnexpectedError,
} from "@open-base/core/lib/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/attachment/attachment/domain/values/attachment-erasure-request.value"
import { completeCompanyApprovedPersonnelActionRequest } from "@/api/http/company/complete-company-approved-personnel-action-request"
import { executeSystemApplicationErasure } from "@/api/http/application-requests/execute-system-application-erasure"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import type { Variables } from "@/bindings"

type DecisionContext = Context & {
  readonly var: Pick<Variables, "bearerReadAuthentication" | "requireCompanyAccess">
}

/** 申請を判断し、承認で終わったら、承認の後の操作を続けて行う。 */
export async function decideSystemApplication(
  c: DecisionContext,
  input: Readonly<{
    number: number
    session: CompanySessionValue
    action: "approve" | "reject"
    decisionTarget: Readonly<{
      proposalVersion: number
      proposalDigest: string
      taskKey: string
      taskRound: number
    }>
    comment: string | null
    decidedAt: Date
  }>,
) {
  if (input.action === "approve") {
    const proposal = await systemProposalQuery(c).findByNumber(input.number)
    if (proposal instanceof Error) {
      return new UnexpectedError("failed to find application", { cause: proposal })
    }
    // 記録の保全は廃止した。承認しても実行する操作が無いので、却下と取り下げだけを受け付ける。
    if (proposal?.completionOperationKey === "system.record.preserve") {
      return new ConflictError(
        "record preservation is no longer available",
        "completion_operation_unavailable",
      )
    }
  }
  const authoritySubject = await new ReadPersonnelActionAuthoritySubject(c).execute({
    applicationId: input.number,
  })
  if (authoritySubject instanceof ApplicationError) {
    return authoritySubject
  }
  const access = withRevisionAccess(
    c,
    await c.var.requireCompanyAccess({ workflowTask: true, applicationId: input.number }),
  )
  const decided = await new RecordApplicationDecision(access, {
    applications: new ApplicationWorkflowAdapter(access),
  }).execute({
    number: input.number,
    actor: { accountId: input.session.accountId, employeeId: input.session.employeeId },
    action: input.action,
    decisionTarget: input.decisionTarget,
    comment: input.comment,
    decidedAt: input.decidedAt,
    authoritySubject,
  })
  // 合議では、反対票で人数が揃い、承認に決まることがある。続きの操作は、承認した人の要求だけが動かす。
  if (
    decided instanceof ApplicationError ||
    decided.status !== "approved" ||
    input.action === "reject"
  ) {
    return decided
  }
  const completed = await completeSystemApplication(c, access, input, decided.operationKey)
  return completed instanceof ApplicationError ? completed : decided
}

async function completeSystemApplication(
  c: DecisionContext,
  access: Context,
  input: Readonly<{ number: number; session: CompanySessionValue; decidedAt: Date }>,
  operationKey: string | null,
): Promise<true | ApplicationError> {
  if (operationKey === null) {
    return true
  }
  if (operationKey === AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY) {
    // 最終承認者が消去権限を持たない場合は承認済みのまま残し、専用の実行操作で確定する。
    const executed = await executeSystemApplicationErasure(c, input.number, input.decidedAt)
    return executed instanceof ApplicationError && !(executed instanceof ForbiddenError)
      ? executed
      : true
  }
  if (operationKey !== "company.personnel-action.apply") {
    return new UnexpectedError("unknown System completion operation")
  }
  const completed = await completeCompanyApprovedPersonnelActionRequest(access, {
    applicationId: input.number,
    session: input.session,
    completedAt: input.decidedAt,
  })
  if (completed instanceof CompanyForbiddenError) {
    return new ForbiddenError(completed.message, completed.code, { cause: completed })
  }
  if (completed instanceof CompanyConflictError) {
    return new ConflictError(completed.message, completed.code, { cause: completed })
  }
  if (completed instanceof CompanyNotFoundError) {
    return new NotFoundError(completed.message, completed.code, { cause: completed })
  }
  if (completed instanceof CompanyUnavailableError) {
    return new UnavailableError(completed.message, completed.code, { cause: completed })
  }
  if (completed instanceof CompanyOperationError) {
    return new UnexpectedError(completed.message, { cause: completed })
  }
  return true
}
