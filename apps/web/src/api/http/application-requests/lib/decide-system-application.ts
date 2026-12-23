import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { findCompanyPersonnelActionRequest } from "@/lib/company/operations/find-company-personnel-action-request"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { resolveActiveSystemAccountId } from "@/api/http/accounts/resolve-active-system-account-id"
import { resolveActiveCompanyAccountParticipant } from "@/api/http/accounts/resolve-active-company-account-participant"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { IsExcludedDecisionParticipantService } from "@open-base/core/company/organization/domain/services/is-excluded-decision-participant.service"
import { completeCompanyApprovedPersonnelActionRequest } from "@/lib/company/operations/complete-company-approved-personnel-action-request"
import {
  CompanyOperationError,
  CompanyForbiddenError,
  CompanyConflictError,
  CompanyNotFoundError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { parseJsonValue } from "@/api/http/application-requests/lib/parse-json-value"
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
import { DecisionTaskService } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import { ApproveSystemTask } from "@open-base/core/system/workflow/application/workflow/approve-system-task"
import { RejectSystemTask } from "@open-base/core/system/workflow/application/workflow/reject-system-task"
import { ReturnSystemTask } from "@open-base/core/system/workflow/application/workflow/return-system-task"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"
import { systemCaseIdSchema } from "@open-base/core/system/workflow/lib/cases/system-case"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
import { SystemDecisionTargetValue } from "@open-base/core/system/workflow/domain/values/workflow/system-decision-target.value"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachments/attachment-erasure-request.value"
import { AttachmentErasureDecisionAuditAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-erasure-decision-audit.adapter"
import { systemProposalQuery } from "@/api/http/application-requests/lib/system-proposal-query"
import { parseJsonPolicy } from "@/api/http/application-requests/lib/parse-json-policy"
import { toProcedureApplicant } from "@/api/http/application-requests/lib/to-procedure-applicant"
import { executeSystemApplicationErasure } from "@/api/http/application-requests/lib/execute-system-application-erasure"

export const decisionTaskService = new DecisionTaskService()

export async function decideSystemApplication(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication" | "session"> },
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
  if (
    proposal.completionOperationKey === "system.record.preserve" &&
    input.action === "approve" &&
    (proposal.status === "pending" ||
      proposal.status === "approved" ||
      proposal.status === "executed")
  ) {
    const session = c.var.session
    const authentication = c.var.bearerReadAuthentication
    if (
      session === null ||
      session.employeeId !== input.actorEmployeeId ||
      authentication === undefined ||
      authentication.accountId !== session.accountId ||
      authentication.machineCredentialId !== null
    ) {
      return new ForbiddenError("cannot replay another employee's decision", "forbidden")
    }
    const attestations = await query.listAttestations(proposal.caseId)
    if (attestations instanceof Error) {
      return new UnexpectedError("failed to verify original decision", { cause: attestations })
    }
    const original = attestations.find(
      (attestation) =>
        attestation.actorAccountId === session.accountId &&
        attestation.taskKey === input.decisionTarget.taskKey &&
        attestation.round === input.decisionTarget.taskRound &&
        attestation.action === "approve" &&
        attestation.comment === input.comment,
    )
    if (original !== undefined) {
      const proof = await new AuthorizeSystemRead(c).execute({
        authentication: authentication,
        at: input.decidedAt,
      })
      if (proof instanceof Error) {
        return new UnexpectedError("failed to verify replay authorization", { cause: proof })
      }
      if (proof === null) {
        return new ForbiddenError("replay authorization changed", "forbidden")
      }
      const guard = await new RequireSystemCaseAccess(c).prepare({
        caseId: proposal.caseId,
        accountId: session.accountId,
        at: input.decidedAt,
      })
      if (guard instanceof Error) {
        return new UnexpectedError("failed to prepare replay guard", { cause: guard })
      }
      const latest = await query.findByNumber(input.number)
      if (latest instanceof Error) {
        return new UnexpectedError("failed to verify replay target", { cause: latest })
      }
      if (
        latest === null ||
        latest.proposalId !== proposal.proposalId ||
        latest.status !== proposal.status ||
        latest.currentTaskKey !== proposal.currentTaskKey ||
        latest.currentTaskRound !== proposal.currentTaskRound
      ) {
        return new ConflictError("application decision target changed", "decision_target_changed")
      }
      const now = new Date(c.env.NOW ?? Date.now())
      const assertions = proof.assertions(now)
      if (assertions instanceof Error) {
        return new ForbiddenError("replay authorization changed", "forbidden")
      }
      try {
        const verified = await c.env.DB.batch([...assertions, guard(now)])
        if (
          verified.length !== assertions.length + 1 ||
          verified.some((result) => !result.success)
        ) {
          return new ConflictError("application decision target changed", "decision_target_changed")
        }
      } catch (cause) {
        return new ConflictError("application decision target changed", "decision_target_changed", {
          cause,
        })
      }
      return { status: proposal.status === "pending" ? "pending" : "approved" }
    }
    if (proposal.status !== "pending") {
      return new ForbiddenError("original approval does not belong to this actor", "forbidden")
    }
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
  const policy = parseJsonPolicy(proposal.decisionPolicyJson)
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
  const actorAccountId = await resolveActiveSystemAccountId(c, session.accountId)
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
  if (applicantParticipant instanceof Error || applicantParticipant === null) {
    return new UnexpectedError("failed to resolve workflow applicant", {
      cause: applicantParticipant instanceof Error ? applicantParticipant : undefined,
    })
  }
  const applicant = await new CompanyEmployeeDirectory(c).findById(applicantParticipant.employeeId)
  if (applicant instanceof Error || applicant === null) {
    return new UnexpectedError("failed to load workflow applicant", {
      cause: applicant instanceof Error ? applicant : undefined,
    })
  }
  let authoritySubjectEmployeeId: EmployeeId | null | undefined
  let targetDepartmentCode: string | null | undefined
  let excludedEmployeeIds: ReadonlySet<EmployeeId> | undefined
  if (proposal.completionOperationKey === "system.record.preserve") {
    const intent = await RecordPreservationProposalValue.restore(payload.value)
    if (intent instanceof Error) {
      return new UnexpectedError("invalid record preservation proposal", { cause: intent })
    }
    authoritySubjectEmployeeId = null
    targetDepartmentCode = null
  }
  if (
    proposal.completionOperationKey ===
    AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    authoritySubjectEmployeeId = null
    targetDepartmentCode = null
  }
  if (proposal.completionOperationKey === "company.personnel-action.apply") {
    const personnelRequest = await findCompanyPersonnelActionRequest(c, session, {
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
  const hasCurrentAuthority = await new RevalidateCompanyProcedureAuthority(c).revalidate({
    step,
    payload: payload.value,
    task: decisionTask,
    representedAccountId,
    subjectEmployeeId:
      authoritySubjectEmployeeId === undefined
        ? applicantParticipant.employeeId
        : authoritySubjectEmployeeId,
    targetDepartmentCode: targetDepartmentCode ?? null,
    excludedEmployeeIds: excludedEmployeeIds ?? new Set(),
    dueAt: proposal.currentTaskDueAt,
    decidedAt: input.decidedAt,
  })
  if (hasCurrentAuthority instanceof Error) {
    return new ForbiddenError("decision authority cannot be revalidated", "forbidden", {
      cause: hasCurrentAuthority,
    })
  }
  if (!hasCurrentAuthority) {
    return new ForbiddenError("decision authority no longer applies", "forbidden")
  }
  const systemAction =
    input.action === "reject" && step?.rejection_behavior === "return" ? "return" : input.action
  if (systemAction === "return" && decisionTask.returnPolicy === "forbidden") {
    return new ForbiddenError("this decision cannot be returned", "forbidden")
  }
  let nextTaskGuards: ReadonlyArray<D1PreparedStatement> = []
  let nextTask = null
  if (systemAction === "approve") {
    const next = await new ResolveCompanyProcedureTask(c).resolveCompanyProcedureTask({
      policy,
      payload: payload.value,
      applicant: toProcedureApplicant(applicant),
      activatedAt: input.decidedAt,
      afterTaskKey: proposal.currentTaskKey,
      authoritySubjectEmployeeId,
      targetDepartmentCode,
      excludedEmployeeIds,
    })
    if (next instanceof Error) {
      return new UnprocessableError(
        "next workflow step cannot be resolved",
        "workflow_unresolvable",
        { cause: next },
      )
    }
    if (next !== null) {
      nextTaskGuards = next.guards
      const caseId = systemCaseIdSchema.safeParse(proposal.caseId)
      if (!caseId.success) {
        return new UnexpectedError("invalid System Case ID")
      }
      const persistence = decisionTaskService.create({
        task: next.task,
        caseId: caseId.data,
        createdByAccountId: proposal.createdByAccountId,
        proposalDigest: proposal.digest,
      })
      if (persistence instanceof Error) {
        return new UnexpectedError("invalid next System Task", { cause: persistence })
      }
      nextTask = persistence
    }
  }
  const caseId = systemCaseIdSchema.safeParse(proposal.caseId)
  if (!caseId.success) {
    return new UnexpectedError("invalid System Case ID")
  }
  let decisionEffects: ReadonlyArray<D1PreparedStatement> = []
  if (
    proposal.completionOperationKey ===
    AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    const erasureAudit = new AttachmentErasureDecisionAuditAdapter(c)
    const audit = erasureAudit.build({
      proposal,
      actorAccountId,
      representedAccountId,
      action: systemAction,
      taskKey: proposal.currentTaskKey,
      round: proposal.currentTaskRound,
      decidedAt: input.decidedAt,
    })
    if (audit instanceof Error) {
      return new UnexpectedError("failed to prepare erasure decision audit", { cause: audit })
    }
    decisionEffects = audit
  }
  const workflow = new SystemWorkflow(c).withGuards({
    decisionGuards: [authorityGuard, ...nextTaskGuards],
    decisionEffects,
  })
  const command = {
    caseId: caseId.data,
    taskKey: proposal.currentTaskKey,
    round: proposal.currentTaskRound,
    actorAccountId,
    representedAccountId,
    delegationId,
    proposalDigest: proposal.digest,
    comment: input.comment,
    decidedAt: input.decidedAt,
    nextTask,
  }
  let result
  if (systemAction === "approve") {
    result = await new ApproveSystemTask(c, { writer: workflow }).execute(command)
  } else if (systemAction === "reject") {
    result = await new RejectSystemTask(c, { writer: workflow }).execute(command)
  } else {
    result = await new ReturnSystemTask(c, { writer: workflow }).execute(command)
  }
  if (result instanceof Error) {
    if (isAbortedByGuard(result)) {
      return new ConflictError("decision authority changed during approval", "authority_changed")
    }
    if (
      isUniqueConstraintError(result) ||
      // System の SQL trigger メッセージ依存。System 側で判別子化するまでの暫定。
      result.message.includes("invalid human attestation")
    ) {
      return new ConflictError("application is already decided", "already_decided")
    }
    return new UnexpectedError("failed to decide System application", { cause: result })
  }

  if (result.caseStatus === "approved") {
    const completed = await completeSystemApplicationIfRequired(c, proposal, input.decidedAt)
    if (completed instanceof ApplicationError) {
      return completed
    }
    return { status: "approved" }
  }

  return { status: result.caseStatus === "rejected" ? "rejected" : "pending" }
}

async function completeSystemApplicationIfRequired(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication" | "session"> },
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
  // 保全実行には原記録の再検査が必要なため、承認後は専用の実行操作へ進む。
  if (proposal.completionOperationKey === "system.record.preserve") {
    return true
  }
  if (proposal.completionOperationKey !== "company.personnel-action.apply") {
    return new UnexpectedError("unknown System completion operation")
  }
  const session = c.var.session
  if (session === null) {
    return new UnexpectedError("authenticated session is missing")
  }
  const completed = await completeCompanyApprovedPersonnelActionRequest(c, {
    applicationId: proposal.number,
    session,
    completedAt,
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
