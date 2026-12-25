import { WithdrawApplication } from "@open-base/core/company/procedure/application/withdraw-application"
import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { openApplicationWrite } from "@/api/http/application-requests/open-application-write"
import { resolveCompanyAccountParticipants } from "@/api/http/accounts/resolve-company-account-participants"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ForbiddenError, InternalError, NotFoundError, UnauthorizedError } from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { positiveIntText } from "@/lib/positive-int-text"
import { validateIntParam } from "@/lib/validate-int-param"
import { zAppApplication } from "@/api/http/application-requests/application-response.schema"
import { ApplicationError } from "@open-base/core/lib/errors"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { parseJsonValue } from "@/api/http/application-requests/parse-json-value"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { toApplicationDecisionTarget } from "@/api/http/application-requests/to-application-decision-target"

// @authorization service - System証拠とCompany主体を合成して所有者・候補者・監査者を判定する
/**
 * GET /application-requests/:applicationRequest — 申請を読む。`version` を渡すと、出し直す前の版を読む。前の版は判断を
 * 待っていないので候補には見せず、その版を出した人、判断した人、全ての申請を読む権限を持つ人だけに見せる。
 */
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", z.object({ version: positiveIntText.optional() })),
  async (c) => {
    const session = c.var.session
    if (session === null) {
      throw new UnauthorizedError()
    }
    const number = validateIntParam(c.req.param("applicationRequest"), "application")
    const query = systemProposalQuery(c)
    const version = c.req.valid("query").version
    const proposal = await query.findByNumber(
      number,
      version === undefined ? undefined : Number(version),
    )
    if (proposal instanceof Error) {
      throw new InternalError("failed to load application", { cause: proposal })
    }
    if (proposal === null || (proposal.status === "cancelled" && version === undefined)) {
      throw new NotFoundError("application not found")
    }
    const requireActiveAccount = new RequireActiveAccount(c)
    const actorAccountId = await requireActiveAccount.execute({ accountId: session.accountId })
    if (actorAccountId instanceof Error) {
      throw new InternalError("failed to resolve canonical workflow actor", {
        cause: actorAccountId,
      })
    }
    const owner = proposal.createdByAccountId === actorAccountId
    const attestations = await query.listAttestations(proposal.caseId)
    if (attestations instanceof Error) {
      throw new InternalError("failed to load decisions", { cause: attestations })
    }
    let participant = attestations.some(
      (attestation) =>
        attestation.actorAccountId === actorAccountId ||
        attestation.representedAccountId === actorAccountId,
    )
    let currentCandidate = false
    let representedAccountId = actorAccountId
    if (!owner && proposal.status === "pending" && proposal.currentTaskKey !== null) {
      const candidates = await query.listTaskCandidateAccountIds({
        caseId: proposal.caseId,
        taskKey: proposal.currentTaskKey,
        round: proposal.currentTaskRound ?? 1,
        at: new Date(c.env.NOW ?? Date.now()),
      })
      if (candidates instanceof Error) {
        throw new InternalError("failed to load decision candidates", { cause: candidates })
      }
      currentCandidate = candidates.includes(actorAccountId)
      if (!currentCandidate) {
        const delegation = await query.findDelegation({
          caseId: proposal.caseId,
          taskKey: proposal.currentTaskKey,
          round: proposal.currentTaskRound ?? 1,
          actorAccountId,
          candidateAccountIds: candidates,
          at: new Date(c.env.NOW ?? Date.now()),
        })
        if (delegation instanceof Error) {
          throw new InternalError("failed to resolve delegation", { cause: delegation })
        }
        currentCandidate = delegation !== null
        if (delegation !== null) {
          representedAccountId = delegation.representedAccountId
        }
      }
      participant = participant || currentCandidate
    }
    if (!owner && !participant && !session.hasPermission("application:read:all")) {
      throw new ForbiddenError()
    }
    const participants = await resolveCompanyAccountParticipants(c, [
      proposal.createdByAccountId,
      ...attestations.flatMap((attestation) => [
        attestation.actorAccountId,
        attestation.representedAccountId,
      ]),
    ])
    if (participants instanceof Error) {
      throw new InternalError("failed to resolve application participants", { cause: participants })
    }
    const participantNames = new Map(
      participants.map((value) => [value.accountId, value.employeeName]),
    )
    const policy = parseSystemProcedurePolicy(proposal.decisionPolicyJson)
    const payload = parseJsonValue(proposal.bodyJson)
    if (policy instanceof Error || payload instanceof Error) {
      throw new InternalError("invalid application data")
    }
    const tasks = await query.listTasks(proposal.caseId)
    if (tasks instanceof Error) {
      throw new InternalError("failed to load workflow progress", { cause: tasks })
    }
    const taskByKey = new Map(tasks.map((task) => [task.key, task]))
    const workflow =
      policy.workflow === null
        ? null
        : {
            current_step_key: proposal.lastTaskKey,
            current_round: proposal.lastTaskRound,
            started_at: tasks.at(0)?.openedAt.toISOString() ?? proposal.createdAt.toISOString(),
            due_at: proposal.currentTaskDueAt?.toISOString() ?? null,
            returned: proposal.status === "returned",
            steps: policy.workflow.steps.map((step) => {
              const task = taskByKey.get(step.key)
              return {
                key: step.key,
                name: step.name,
                rejection_behavior: step.rejection_behavior,
                status:
                  task === undefined
                    ? "waiting"
                    : task.outcome === "pending"
                      ? "pending"
                      : task.outcome,
              }
            }),
            approvals: attestations.map((attestation, index) => ({
              id: index + 1,
              step_key: attestation.taskKey,
              round: attestation.round,
              approver_name: participantNames.get(attestation.actorAccountId) ?? "",
              represented_approver_name:
                participantNames.get(attestation.representedAccountId) ?? "",
              action: attestation.action,
              comment: attestation.comment,
              created_at: attestation.decidedAt.toISOString(),
            })),
          }

    const state = new ApplicationStateValue({ proposal })

    return c.json(
      zAppApplication.parse({
        id: proposal.number,
        decision_target: toApplicationDecisionTarget(state),
        can_decide:
          currentCandidate &&
          !attestations.some(
            (attestation) =>
              attestation.taskKey === proposal.currentTaskKey &&
              attestation.round === proposal.currentTaskRound &&
              (attestation.actorAccountId === actorAccountId ||
                attestation.representedAccountId === representedAccountId),
          ),
        template_code: proposal.procedureKey,
        template_name: proposal.title,
        applicant_name: participantNames.get(proposal.createdByAccountId) ?? "",
        subject: null,
        target_department: null,
        status: state.status,
        current_step: state.currentStep,
        payload: payload.value,
        created_at: proposal.createdAt.toISOString(),
        approvals:
          policy.workflow === null
            ? attestations
                .filter((attestation) => attestation.action !== "return")
                .map((attestation, index) => ({
                  id: index + 1,
                  approver_name: participantNames.get(attestation.actorAccountId) ?? "",
                  action: attestation.action,
                  comment: attestation.comment,
                  created_at: attestation.decidedAt.toISOString(),
                }))
            : [],
        approver_roles: policy.approverRoles,
        workflow,
      }),
      200,
    )
  },
)

// @authorization owner - 判断履歴を削除せず未完了Caseを取消す
export const DELETE = factory.createHandlers(verifyBearer, async (c) => {
  const session = c.var.session
  if (session === null) {
    throw new UnauthorizedError()
  }
  const { company, deps } = await openApplicationWrite(c)
  const withdrawApplication = new WithdrawApplication(company, deps)
  const withdrawn = await withdrawApplication.execute({
    number: validateIntParam(c.req.param("applicationRequest"), "application"),
    accountId: session.accountId,
    withdrawnAt: new Date(c.env.NOW ?? Date.now()),
  })
  if (withdrawn instanceof ApplicationError) {
    throw toHttpException(withdrawn)
  }

  return c.body(null, 204)
})
