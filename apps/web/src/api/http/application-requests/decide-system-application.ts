import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { FindPersonnelActionRequest } from "@open-base/core/company/personnel/interface/queries/find-personnel-action-request"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { resolveActiveCompanyAccountParticipant } from "@/api/http/accounts/resolve-active-company-account-participant"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { IsExcludedDecisionParticipantService } from "@open-base/core/company/organization/domain/services/is-excluded-decision-participant.service"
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
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { isUniqueConstraintError } from "@open-base/core/lib/d1/is-unique-constraint-error"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { PrepareWorkflowDecision } from "@open-base/core/system/workflow/interface/operations/prepare-workflow-decision"
import { SaveWorkflowCase } from "@open-base/core/system/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/system/workflow/interface/queries/find-workflow-case"
import { SystemDecisionTargetValue } from "@open-base/core/system/workflow/domain/values/system-decision-target.value"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentErasureDecisionAuditAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-erasure-decision-audit.adapter"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { toProcedureApplicant } from "@/api/http/application-requests/to-procedure-applicant"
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
  const query = systemProposalQuery(c)
  const proposal = await query.findByNumber(input.number)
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
  if (
    expected instanceof Error ||
    proposal.version !== input.decisionTarget.proposalVersion ||
    proposal.digest !== input.decisionTarget.proposalDigest
  ) {
    return new ConflictError("application decision target changed", "decision_target_changed")
  }
  // 記録の保全は廃止した。承認しても実行する操作が無いので、却下と取り下げだけを受け付ける。
  if (proposal.completionOperationKey === "system.record.preserve" && input.action === "approve") {
    return new ConflictError(
      "record preservation is no longer available",
      "completion_operation_unavailable",
    )
  }
  if (current instanceof Error || !expected.equals(current)) {
    return new ConflictError("application decision target changed", "decision_target_changed")
  }
  if (
    input.action === "approve" &&
    (proposal.status === "approved" || proposal.status === "executed")
  ) {
    const completed = await completeSystemApplicationIfRequired(c, proposal, input.decidedAt)
    return completed instanceof ApplicationError ? completed : { status: "approved" }
  }
  if (
    proposal.status !== "pending" ||
    proposal.currentTaskKey === null ||
    proposal.currentTaskRound === null
  ) {
    return new ConflictError("application is already decided", "already_decided")
  }
  const policy = parseSystemProcedurePolicy(proposal.decisionPolicyJson)
  const payload = parseJsonValue(proposal.bodyJson)
  if (policy instanceof Error || payload instanceof Error) {
    return new UnexpectedError("invalid application procedure")
  }
  const step = policy.workflow?.steps.find((candidate) => candidate.key === proposal.currentTaskKey)
  if (step === undefined) {
    return new ForbiddenError("decision authority is undefined", "forbidden")
  }
  const tasks = await query.listTasks(proposal.caseId)
  if (tasks instanceof Error) {
    return new UnexpectedError("failed to load frozen decision rules", { cause: tasks })
  }
  const decisionTask = tasks.find(
    (task) => task.key === proposal.currentTaskKey && task.round === proposal.currentTaskRound,
  )
  if (decisionTask === undefined) {
    return new ConflictError("current decision task is missing", "already_decided")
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
  const candidateAccountIds = await query.listTaskCandidateAccountIds({
    caseId: proposal.caseId,
    taskKey: proposal.currentTaskKey,
    round: proposal.currentTaskRound,
    at: input.decidedAt,
  })
  if (candidateAccountIds instanceof Error) {
    return new UnexpectedError("failed to load decision candidates", {
      cause: candidateAccountIds,
    })
  }
  const authorityGuard = await new CompanyAuthoritySnapshotGuard(c).execute({
    accountIds: [...candidateAccountIds, proposal.createdByAccountId, actorAccountId],
    employeeCodes: (policy.workflow?.steps ?? []).flatMap((workflowStep) =>
      [...workflowStep.approvers, ...workflowStep.escalation_approvers].flatMap((selector) =>
        selector.type === "employee" ? [selector.employee_code] : [],
      ),
    ),
  })
  if (authorityGuard instanceof Error) {
    return new UnexpectedError("failed to capture Company decision authority", {
      cause: authorityGuard,
    })
  }
  const actor = await resolveActiveCompanyAccountParticipant(c, actorAccountId)
  if (actor instanceof Error) {
    return new UnexpectedError("failed to resolve Company workflow actor", { cause: actor })
  }
  if (actor === null || actor.employeeId !== input.actorEmployeeId) {
    return new ForbiddenError("workflow actor is not active", "forbidden")
  }
  let representedAccountId = actorAccountId
  let delegationId: string | null = null
  if (!candidateAccountIds.includes(actorAccountId)) {
    if (step.allow_delegation === false || decisionTask.delegationPolicy === "forbidden") {
      return new ForbiddenError("workflow step does not allow delegation", "forbidden")
    }
    const delegation = await query.findDelegation({
      caseId: proposal.caseId,
      taskKey: proposal.currentTaskKey,
      round: proposal.currentTaskRound,
      actorAccountId,
      candidateAccountIds,
      at: input.decidedAt,
    })
    if (delegation instanceof Error) {
      return new UnexpectedError("failed to resolve delegation", { cause: delegation })
    }
    if (delegation === null) {
      return new ForbiddenError("not eligible to decide application", "forbidden")
    }
    representedAccountId = delegation.representedAccountId
    delegationId = delegation.id
  }
  const represented = await resolveActiveCompanyAccountParticipant(c, representedAccountId)
  if (represented instanceof Error) {
    return new UnexpectedError("failed to revalidate Company decision authority", {
      cause: represented,
    })
  }
  if (represented === null) {
    return new ForbiddenError("decision authority is no longer active", "forbidden")
  }
  const applicantParticipant = await resolveActiveCompanyAccountParticipant(
    c,
    proposal.createdByAccountId,
  )
  if (applicantParticipant instanceof Error) {
    return new UnexpectedError("failed to resolve workflow applicant", {
      cause: applicantParticipant,
    })
  }
  // 申請者が退職したか、アカウントと従業員の対応が外れていれば null になる。
  const applicant =
    applicantParticipant === null
      ? null
      : await new CompanyEmployeeDirectory(c).findById(applicantParticipant.employeeId)
  if (applicant instanceof Error) {
    return new UnexpectedError("failed to load workflow applicant", { cause: applicant })
  }
  let authoritySubjectEmployeeId: EmployeeId | null | undefined
  let targetDepartmentCode: string | null | undefined
  let excludedEmployeeIds: ReadonlySet<EmployeeId> | undefined
  if (
    proposal.completionOperationKey === "system.record.preserve" ||
    proposal.completionOperationKey ===
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    authoritySubjectEmployeeId = null
    targetDepartmentCode = null
  }
  if (proposal.completionOperationKey === "company.personnel-action.apply") {
    const personnelRequest = await new FindPersonnelActionRequest(c).execute({
      session,
      applicationId: proposal.number,
    })
    if (personnelRequest instanceof CompanyConflictError) {
      return new ConflictError(personnelRequest.message, personnelRequest.code)
    }
    if (personnelRequest instanceof Error) {
      return new UnexpectedError("failed to load personnel request", { cause: personnelRequest })
    }
    if (personnelRequest === null) {
      return new UnexpectedError("Company personnel action association is missing")
    }
    authoritySubjectEmployeeId = personnelRequest.targetEmployeeId
    targetDepartmentCode = personnelRequest.targetDepartmentCode
    excludedEmployeeIds = new Set(
      personnelRequest.targetEmployeeId === null
        ? [personnelRequest.requestedByEmployeeId]
        : [personnelRequest.requestedByEmployeeId, personnelRequest.targetEmployeeId],
    )
  }
  if (
    excludedEmployeeIds !== undefined &&
    new IsExcludedDecisionParticipantService().isExcludedDecisionParticipant({
      actorEmployeeId: actor.employeeId,
      representedEmployeeId: represented.employeeId,
      excludedEmployeeIds,
    })
  ) {
    return new ForbiddenError("excluded from deciding this application", "forbidden")
  }
  // 上長のように申請者から決まる資格は、申請者が居ないと確かめ直せない。その申請は承認できず、却下して片付けるだけに
  // なるので、提出した時に固定した判断者の却下を認める。
  const hasCurrentAuthority =
    (applicant === null && authoritySubjectEmployeeId === undefined) ||
    (await new RevalidateCompanyProcedureAuthority(c).revalidate({
      step,
      payload: payload.value,
      task: decisionTask,
      representedAccountId,
      subjectEmployeeId:
        authoritySubjectEmployeeId === undefined
          ? (applicant?.id ?? null)
          : authoritySubjectEmployeeId,
      targetDepartmentCode: targetDepartmentCode ?? null,
      excludedEmployeeIds: excludedEmployeeIds ?? new Set(),
      dueAt: proposal.currentTaskDueAt,
      decidedAt: input.decidedAt,
    }))
  if (
    hasCurrentAuthority instanceof CompanyConflictError &&
    hasCurrentAuthority.code === "organization_revision_conflict"
  ) {
    return new ConflictError("decision authority changed during approval", "authority_changed", {
      cause: hasCurrentAuthority,
    })
  }
  if (hasCurrentAuthority instanceof Error) {
    return new ForbiddenError("decision authority cannot be revalidated", "forbidden", {
      cause: hasCurrentAuthority,
    })
  }
  if (!hasCurrentAuthority) {
    return new ForbiddenError("decision authority no longer applies", "forbidden")
  }
  // 申請者が居ない申請を差し戻すと、直して出し直す人が居ないまま残る。
  const systemAction =
    input.action === "reject" && step.rejection_behavior === "return" && applicant !== null
      ? "return"
      : input.action
  if (systemAction === "return" && decisionTask.returnPolicy === "forbidden") {
    return new ForbiddenError("this decision cannot be returned", "forbidden")
  }
  // 全員の反対でなければ却下にならない段階では、反対票でも承認に決まることがあるので、次の段階を用意しておく。
  const resolved =
    systemAction === "return" ||
    (systemAction === "reject" && decisionTask.negativeDecisionRule === "any-reject")
      ? null
      : applicant === null
        ? new ConflictError("application owner is no longer an employee", "applicant_inactive")
        : await new ResolveCompanyProcedureTask(c).resolveCompanyProcedureTask({
            policy,
            payload: payload.value,
            applicant: toProcedureApplicant(applicant),
            activatedAt: input.decidedAt,
            afterTaskKey: proposal.currentTaskKey,
            authoritySubjectEmployeeId,
            targetDepartmentCode,
            excludedEmployeeIds,
          })
  const next =
    resolved instanceof Error && !(resolved instanceof ConflictError)
      ? new UnprocessableError("next workflow step cannot be resolved", "workflow_unresolvable", {
          cause: resolved,
        })
      : resolved
  if (systemAction === "approve" && next instanceof Error) {
    return next
  }
  let decisionEffects: ReadonlyArray<D1PreparedStatement> = []
  if (
    proposal.completionOperationKey ===
    AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    // 判断できる人かは、判断を保存する文と同じバッチの authorityGuard が確かめる。
    const audit = new AttachmentErasureDecisionAuditAdapter(
      withSystemAccess(c, {
        accountId: actorAccountId,
        guards: [],
        authorization: { representedAccountId },
        now: input.decidedAt,
      }),
    ).build({
      proposal,
      action: systemAction,
      taskKey: proposal.currentTaskKey,
      round: proposal.currentTaskRound,
    })
    if (audit instanceof Error) {
      return new UnexpectedError("failed to prepare erasure decision audit", { cause: audit })
    }
    decisionEffects = audit
  }
  const workflowCase = await new FindWorkflowCase(c).execute({ caseId: proposal.caseId })
  if (workflowCase instanceof Error || workflowCase === null) {
    return new UnexpectedError("failed to load System case", { cause: workflowCase })
  }
  const decided = new PrepareWorkflowDecision(c).execute({
    workflowCase,
    taskKey: proposal.currentTaskKey,
    round: proposal.currentTaskRound,
    actorAccountId,
    representedAccountId,
    delegationId,
    action: systemAction,
    comment: input.comment,
    decidedAt: input.decidedAt,
    nextTask: next === null || next instanceof Error ? next : next.task,
  })
  if (decided instanceof Error) {
    if (next instanceof Error && decided.reason === "next_task_unresolved") {
      return next
    }
    return ["invalid_transition", "duplicate_attestation", "ineligible_decider"].includes(
      decided.reason,
    )
      ? new ConflictError("application is already decided", "already_decided", { cause: decided })
      : new UnexpectedError("invalid System decision", { cause: decided })
  }
  const saved = await new SaveWorkflowCase(c).execute({
    before: [authorityGuard, ...(next === null || next instanceof Error ? [] : next.guards)],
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
