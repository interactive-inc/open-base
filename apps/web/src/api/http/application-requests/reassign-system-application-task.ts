import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { resolveActiveCompanyAccountParticipant } from "@/api/http/accounts/resolve-active-company-account-participant"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { canRepairWorkflow } from "@/api/http/application-requests/can-repair-workflow"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import type { StartSystemProcedureTask } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import { systemCaseIdSchema } from "@open-base/core/system/workflow/lib/system-case"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { decisionTaskService } from "@/api/http/application-requests/decide-system-application"

export async function reassignSystemApplicationTask(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    number: number
    candidateEmployeeIds: ReadonlyArray<EmployeeId>
    requiredApprovals: number | undefined
    reason: string
    reassignedAt: Date
  }>,
): Promise<
  | Readonly<{
      status: "pending"
      stepKey: string
      round: number
      candidateEmployeeIds: ReadonlyArray<EmployeeId>
    }>
  | ApplicationError
> {
  const session = c.var.session
  if (session === null || !canRepairWorkflow(session)) {
    return new ForbiddenError("cannot repair application workflows", "forbidden")
  }
  const query = systemProposalQuery(c)
  const proposal = await query.findByNumber(input.number)
  if (proposal instanceof Error) {
    return new UnexpectedError("failed to load application", { cause: proposal })
  }
  if (proposal === null || proposal.status === "cancelled") {
    return new NotFoundError("application not found", "application_not_found")
  }
  if (
    proposal.status !== "pending" ||
    proposal.currentTaskKey === null ||
    proposal.currentTaskRound === null
  ) {
    return new ConflictError("workflow is not pending", "already_decided")
  }
  const policy = parseSystemProcedurePolicy(proposal.decisionPolicyJson)
  if (policy instanceof Error || policy.workflow === null) {
    return new NotFoundError("workflow instance not found", "workflow_not_found")
  }
  const applicant = await resolveActiveCompanyAccountParticipant(c, proposal.createdByAccountId)
  if (applicant instanceof Error || applicant === null) {
    return new UnexpectedError("failed to resolve application owner", {
      cause: applicant instanceof Error ? applicant : undefined,
    })
  }
  const candidateEmployeeIds = [...new Set(input.candidateEmployeeIds)]
  if (
    candidateEmployeeIds.length === 0 ||
    candidateEmployeeIds.includes(applicant.employeeId) ||
    candidateEmployeeIds.includes(session.employeeId)
  ) {
    return new UnprocessableError("applicant cannot be the repair approver", "invalid_candidate")
  }
  const tasks = await query.listTasks(proposal.caseId)
  if (tasks instanceof Error) {
    return new UnexpectedError("failed to load workflow task", { cause: tasks })
  }
  const currentTask = tasks.find(
    (task) => task.key === proposal.currentTaskKey && task.round === proposal.currentTaskRound,
  )
  if (currentTask === undefined) {
    return new UnexpectedError("current System Task is missing")
  }
  const requiredApprovals = input.requiredApprovals ?? currentTask.requiredApprovals
  if (requiredApprovals !== currentTask.requiredApprovals) {
    return new UnprocessableError(
      "required approvals must preserve the frozen quorum",
      "workflow_quorum_mismatch",
    )
  }
  if (
    candidateEmployeeIds.length < requiredApprovals ||
    candidateEmployeeIds.length < currentTask.requiredParticipants
  ) {
    return new UnprocessableError(
      "repair candidates cannot satisfy the frozen quorum",
      "workflow_unresolvable",
    )
  }
  const accountIds = await resolveSystemAccountIdsForEmployees(c, candidateEmployeeIds)
  if (accountIds instanceof Error) {
    return new UnexpectedError("failed to resolve repair candidate accounts", {
      cause: accountIds,
    })
  }
  const participants = await resolveCompanyAccountParticipants(c, accountIds)
  if (participants instanceof Error) {
    return new UnexpectedError("failed to resolve repair candidates", { cause: participants })
  }
  const liveParticipants = participants.filter(
    (participant) => participant.status === "ACTIVE" || participant.status === "ON_LEAVE",
  )
  const resolvedEmployeeIds = new Set(liveParticipants.map((participant) => participant.employeeId))
  if (candidateEmployeeIds.some((employeeId) => !resolvedEmployeeIds.has(employeeId))) {
    return new UnprocessableError(
      "a repair candidate has no active account",
      "workflow_unresolvable",
    )
  }
  const actorAccountId = await new RequireActiveAccount(c).execute({ accountId: session.accountId })
  if (actorAccountId instanceof Error) {
    return new UnexpectedError("failed to resolve canonical workflow actor", {
      cause: actorAccountId,
    })
  }
  const resolutionId = crypto.randomUUID()
  const candidates: StartSystemProcedureTask["candidates"][number][] = []
  for (const participant of liveParticipants) {
    const evidence = CanonicalSystemJsonValue.create({
      actorAccountId,
      candidateAccountId: participant.accountId,
      candidateEmployeeId: participant.employeeId,
      reason: input.reason,
      reassignedAt: input.reassignedAt.toISOString(),
    })
    if (evidence instanceof Error) {
      return new UnexpectedError("failed to canonicalize repair evidence", { cause: evidence })
    }
    const digest = await ProposalDigestValue.create(evidence)
    if (digest instanceof Error) {
      return new UnexpectedError("failed to digest repair evidence", { cause: digest })
    }
    candidates.push({
      accountId: participant.accountId,
      source: "primary",
      evidenceContext: "company",
      evidenceKind: "manual-workflow-repair",
      evidenceId: resolutionId,
      evidenceVersion: input.reassignedAt.toISOString(),
      eligibilityDigest: digest.toString(),
      eligibleFrom: null,
      resolvedAt: input.reassignedAt,
    })
  }
  const caseId = systemCaseIdSchema.safeParse(proposal.caseId)
  if (!caseId.success) {
    return new UnexpectedError("invalid System Case ID")
  }
  const round = proposal.currentTaskRound + 1
  const replacement = decisionTaskService.create({
    task: {
      key: proposal.currentTaskKey,
      requiredApprovals,
      requiredParticipants: currentTask.requiredParticipants,
      negativeDecisionRule: currentTask.negativeDecisionRule,
      delegationPolicy: currentTask.delegationPolicy,
      returnPolicy: currentTask.returnPolicy,
      openedAt: input.reassignedAt,
      dueAt: null,
      candidates,
      excludedAccountIds: [actorAccountId],
    },
    caseId: caseId.data,
    createdByAccountId: proposal.createdByAccountId,
    proposalDigest: proposal.digest,
    round,
  })
  if (replacement instanceof Error) {
    return new UnprocessableError("invalid workflow repair", "invalid_candidate", {
      cause: replacement,
    })
  }
  const result = await new SystemWorkflow(c).withGuards({}).reassign({
    caseId: proposal.caseId,
    taskKey: proposal.currentTaskKey,
    round: proposal.currentTaskRound,
    reassignedAt: input.reassignedAt,
    replacement,
  })
  if (result instanceof ApplicationError) {
    return result
  }
  if (result instanceof Error) {
    return new UnexpectedError("failed to reassign workflow", { cause: result })
  }

  return { status: "pending", stepKey: proposal.currentTaskKey, round, candidateEmployeeIds }
}
