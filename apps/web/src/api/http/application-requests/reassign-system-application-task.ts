import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { RequireActiveAccount } from "@open-base/core/access/identity/interface/queries/require-active-account"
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
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { PrepareWorkflowReassignment } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-reassignment"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"
import { InvalidSystemWorkflowError } from "@open-base/core/approval/workflow/domain/errors"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"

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
  if (applicant instanceof Error) {
    return new UnexpectedError("failed to resolve application owner", { cause: applicant })
  }
  const candidateEmployeeIds = [...new Set(input.candidateEmployeeIds)]
  if (
    candidateEmployeeIds.length === 0 ||
    candidateEmployeeIds.some(
      (employeeId) => employeeId === applicant?.employeeId || employeeId === session.employeeId,
    )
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
  const candidates: ResolvedDecisionTask["candidates"][number][] = []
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

    candidates.push({
      accountId: participant.accountId,
      source: "primary",
      evidenceContext: "company",
      evidenceKind: "manual-workflow-repair",
      evidenceId: resolutionId,
      evidenceVersion: input.reassignedAt.toISOString(),
      eligibilityDigest: digest.value,
      eligibleFrom: null,
      resolvedAt: input.reassignedAt,
    })
  }
  const workflowCase = await new FindWorkflowCase(c).execute({ caseId: proposal.caseId })
  if (workflowCase instanceof Error || workflowCase === null) {
    return new UnexpectedError("failed to load System case", { cause: workflowCase })
  }
  const reassigned = new PrepareWorkflowReassignment(c).execute({
    workflowCase,
    candidates,
    excludedAccountIds: [actorAccountId],
    reassignedAt: input.reassignedAt,
  })
  if (
    reassigned instanceof InvalidSystemWorkflowError &&
    reassigned.reason !== "invalid_transition"
  ) {
    return new UnprocessableError("invalid workflow repair", "invalid_candidate", {
      cause: reassigned,
    })
  }
  const saved =
    reassigned instanceof Error
      ? reassigned
      : await new SaveWorkflowCase(c).execute({ statements: reassigned.statements })
  if (saved instanceof InvalidSystemWorkflowError || saved instanceof ConflictError) {
    return new ConflictError("workflow is not repairable", "workflow_not_repairable", {
      cause: saved,
    })
  }
  if (saved instanceof Error) {
    return new UnexpectedError("failed to reassign workflow", { cause: saved })
  }

  return {
    status: "pending",
    stepKey: proposal.currentTaskKey,
    round: proposal.currentTaskRound + 1,
    candidateEmployeeIds,
  }
}
