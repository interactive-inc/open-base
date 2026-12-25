import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { FindPersonnelActionRequest } from "@open-base/core/company/personnel/interface/queries/find-personnel-action-request"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { completeCompanyApprovedPersonnelActionRequest } from "@/api/http/company/complete-company-approved-personnel-action-request"
import {
  CompanyOperationError,
  CompanyForbiddenError,
  CompanyConflictError,
  CompanyNotFoundError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { isUniqueConstraintError } from "@open-base/core/lib/d1/is-unique-constraint-error"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { SystemDecisionTargetValue } from "@open-base/core/system/workflow/domain/values/system-decision-target.value"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentErasureDecisionAuditAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-erasure-decision-audit.adapter"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { withSystemAccess } from "@/api/http/system/with-system-access"
import { executeSystemApplicationErasure } from "@/api/http/application-requests/execute-system-application-erasure"

export async function decideSystemApplication(
  c: Context & {
    readonly var: Pick<Variables, "bearerReadAuthentication" | "requireCompanyAccess" | "session">
  },
  input: Readonly<{
    number: number
    actorEmployeeId: EmployeeId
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
): Promise<Readonly<{ status: "pending" | "approved" | "rejected" }> | ApplicationError> {
  const proposal = await systemProposalQuery(c).findByNumber(input.number)
  if (proposal instanceof Error) {
    return new UnexpectedError("failed to find application", { cause: proposal })
  }
  if (proposal === null || proposal.status === "cancelled") {
    return new NotFoundError("application not found", "application_not_found")
  }
  const expected = SystemDecisionTargetValue.create(input.decisionTarget)
  const current = SystemDecisionTargetValue.create({
    proposalVersion: proposal.version,
    proposalDigest: proposal.digest,
    taskKey: proposal.currentTaskKey ?? proposal.lastTaskKey,
    taskRound: proposal.currentTaskRound ?? proposal.lastTaskRound,
  })
  if (expected instanceof Error || current instanceof Error || !expected.equals(current)) {
    return new ConflictError("application decision target changed", "decision_target_changed")
  }
  // 記録の保全は廃止した。承認しても実行する操作が無いので、却下と取り下げだけを受け付ける。
  if (proposal.completionOperationKey === "system.record.preserve" && input.action === "approve") {
    return new ConflictError(
      "record preservation is no longer available",
      "completion_operation_unavailable",
    )
  }
  if (
    input.action === "approve" &&
    (proposal.status === "approved" || proposal.status === "executed")
  ) {
    const completed = await completeSystemApplicationIfRequired(c, proposal, input.decidedAt)
    return completed instanceof ApplicationError ? completed : { status: "approved" }
  }
  const session = c.var.session
  if (session === null || session.employeeId !== input.actorEmployeeId) {
    return new ForbiddenError("cannot decide as another employee", "forbidden")
  }
  const actorAccountId = await new RequireActiveAccount(c).execute({ accountId: session.accountId })
  if (actorAccountId instanceof Error) {
    return new UnexpectedError("failed to resolve canonical workflow actor", {
      cause: actorAccountId,
    })
  }
  const authoritySubject =
    proposal.completionOperationKey === "company.personnel-action.apply"
      ? await findPersonnelAuthoritySubject(c, session, proposal.number)
      : null
  if (authoritySubject instanceof ApplicationError) {
    return authoritySubject
  }
  const decided = await new PrepareProcedureDecision(c).execute({
    caseId: proposal.caseId,
    decisionPolicyJson: proposal.decisionPolicyJson,
    actor: { accountId: actorAccountId, employeeId: session.employeeId },
    action: input.action,
    decisionTarget: input.decisionTarget,
    comment: input.comment,
    decidedAt: input.decidedAt,
    authoritySubject,
  })
  if (decided instanceof ApplicationError) {
    return decided
  }
  let decisionEffects: ReadonlyArray<D1PreparedStatement> = []
  if (
    proposal.completionOperationKey ===
    AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    // 判断できる人かは、判断を保存する文と同じバッチで `guards` が確かめる。
    const audit = new AttachmentErasureDecisionAuditAdapter(
      withSystemAccess(c, {
        accountId: actorAccountId,
        guards: [],
        authorization: { representedAccountId: decided.representedAccountId },
        now: input.decidedAt,
      }),
    ).build({
      proposal,
      action: decided.action,
      taskKey: input.decisionTarget.taskKey,
      round: input.decisionTarget.taskRound,
    })
    if (audit instanceof Error) {
      return new UnexpectedError("failed to prepare erasure decision audit", { cause: audit })
    }
    decisionEffects = audit
  }
  const saved = await new SaveWorkflowCase(c).execute({
    before: decided.guards,
    statements: decided.statements,
    after: decisionEffects,
  })
  if (saved instanceof Error) {
    if (isAbortedByGuard(saved) || isAbortedByGuard(saved.cause, "workflow_account_unavailable")) {
      return new ConflictError("decision authority changed during approval", "authority_changed", {
        cause: saved,
      })
    }
    // ほかの人の判断が先に保存された。段階はまだ判断を待っていることがある。
    if (saved instanceof ConflictError) {
      return new ConflictError("application decision target changed", "decision_target_changed", {
        cause: saved,
      })
    }
    if (
      isUniqueConstraintError(saved) ||
      // System の SQL trigger メッセージ依存。委任が保存の直前に取り消されたときに届く。
      saved.message.includes("invalid human attestation")
    ) {
      return new ConflictError("application is already decided", "already_decided", {
        cause: saved,
      })
    }
    return new UnexpectedError("failed to decide System application", { cause: saved })
  }

  if (decided.workflowCase.status === "approved") {
    const completed = await completeSystemApplicationIfRequired(c, proposal, input.decidedAt)
    if (completed instanceof ApplicationError) {
      return completed
    }
    return { status: "approved" }
  }

  return { status: decided.workflowCase.status === "rejected" ? "rejected" : "pending" }
}

/** 人事変更の申請では、判断する人の資格を申請者でなく対象者と行き先の部署に対して見て、申請者と対象者を外す。 */
async function findPersonnelAuthoritySubject(
  c: Context,
  session: CompanySessionValue,
  applicationId: number,
): Promise<ProcedureAuthoritySubject | ApplicationError> {
  const request = await new FindPersonnelActionRequest(c).execute({ session, applicationId })
  if (request instanceof CompanyConflictError) {
    return new ConflictError(request.message, request.code)
  }
  if (request instanceof Error) {
    return new UnexpectedError("failed to load personnel request", { cause: request })
  }
  if (request === null) {
    return new UnexpectedError("Company personnel action association is missing")
  }
  return {
    employeeId: request.targetEmployeeId,
    departmentCode: request.targetDepartmentCode,
    excludedEmployeeIds: new Set(
      request.targetEmployeeId === null
        ? [request.requestedByEmployeeId]
        : [request.requestedByEmployeeId, request.targetEmployeeId],
    ),
  }
}

async function completeSystemApplicationIfRequired(
  c: Context & {
    readonly var: Pick<Variables, "bearerReadAuthentication" | "requireCompanyAccess" | "session">
  },
  proposal: SystemProposalView,
  completedAt: Date,
): Promise<true | ApplicationError> {
  if (proposal.completionOperationKey === null) {
    return true
  }
  if (
    proposal.completionOperationKey ===
    AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    // 最終承認者が消去権限を持たない場合は承認済みのまま残し、専用の実行操作で確定する。
    const executed = await executeSystemApplicationErasure(c, proposal.number, completedAt)
    return executed instanceof ForbiddenError
      ? true
      : executed instanceof ApplicationError
        ? executed
        : true
  }
  if (proposal.completionOperationKey !== "company.personnel-action.apply") {
    return new UnexpectedError("unknown System completion operation")
  }
  const session = c.var.session
  if (session === null) {
    return new UnexpectedError("authenticated session is missing")
  }
  const access = await c.var.requireCompanyAccess({
    workflowTask: true,
    applicationId: proposal.number,
  })
  const completed = await completeCompanyApprovedPersonnelActionRequest(
    withRevisionAccess(c, access),
    { applicationId: proposal.number, session, completedAt },
  )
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
