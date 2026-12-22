import { verificationPlanFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-plan-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { RecordProcedureDecisionContext } from "@open-base/core/system/record/interface/ports/record-procedure-decision-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordRetirementReviewError } from "@open-base/core/system/record/application/records/errors"
import { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"

type OperationOptions = RecordProcedureDecisionContext &
  Readonly<{
    source: Readonly<{ planId: string; sourceNamespace: string; ownerContext: string }>
  }>
type Command = Readonly<{ authentication: SystemReadAuthentication; number: number }>

type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  number: number
}>

/** 固定した撤去計画と検査結果を現在の判断資格で開示し、開示前に監査を確定する。 */
export class ReviewRecordRetirementAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    try {
      return await this.review(props.options, props)
    } catch (cause) {
      return new RecordRetirementReviewError("unavailable", { cause })
    }
  }

  private async review(options: OperationOptions, input: Command) {
    if (!Number.isSafeInteger(input.number) || input.number < 1) {
      return new RecordRetirementReviewError("invalid")
    }

    if (!/^\S{1,255}$/.test(options.source.sourceNamespace)) {
      return new RecordRetirementReviewError("unavailable")
    }

    const authentication = input.authentication

    if (authentication.machineCredentialId !== null) {
      return new RecordRetirementReviewError("forbidden")
    }

    const at = options.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      return new RecordRetirementReviewError("unavailable")
    }

    if (proof === null || !proof.permissionKeys.has("system:procedure:read")) {
      return new RecordRetirementReviewError("forbidden")
    }

    const query = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ["system.record.retire"],
    })

    const proposal = await query.findByNumber(input.number)

    if (proposal instanceof Error) {
      return new RecordRetirementReviewError("unavailable")
    }

    if (proposal === null) {
      return new RecordRetirementReviewError("not_found")
    }

    const value = await RecordRetirementProposalValue.restore(JSON.parse(proposal.bodyJson))

    if (
      value instanceof Error ||
      value.digest.toString() !== proposal.digest ||
      value.actorAccountId !== proposal.createdByAccountId
    ) {
      return new RecordRetirementReviewError("unavailable")
    }

    const plan = verificationPlanFields(value.plan)

    if (
      plan.id !== options.source.planId ||
      plan.ownerContext !== options.source.ownerContext ||
      plan.sourceNamespace !== options.source.sourceNamespace
    ) {
      return new RecordRetirementReviewError("not_found")
    }

    if (
      proposal.status !== "pending" ||
      proposal.currentTaskKey === null ||
      proposal.currentTaskRound === null
    ) {
      return new RecordRetirementReviewError("conflict")
    }

    const caseGuard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: proposal.caseId,
      accountId: authentication.accountId,
      at,
    })

    if (caseGuard instanceof Error) {
      return new RecordRetirementReviewError("unavailable")
    }

    const current = await query.findByNumber(proposal.number)

    if (
      current === null ||
      current instanceof Error ||
      current.caseId !== proposal.caseId ||
      current.status !== proposal.status ||
      current.digest !== proposal.digest ||
      current.currentTaskKey !== proposal.currentTaskKey ||
      current.currentTaskRound !== proposal.currentTaskRound
    ) {
      return new RecordRetirementReviewError("conflict")
    }

    const target = {
      proposal_version: proposal.version,
      proposal_digest: proposal.digest,
      task_key: proposal.currentTaskKey,
      task_round: proposal.currentTaskRound,
    }

    const decision = await options.prepareDecision({
      proposal,
      decisionTarget: {
        proposalVersion: target.proposal_version,
        proposalDigest: target.proposal_digest,
        taskKey: target.task_key,
        taskRound: target.task_round,
      },
      actorAccountId: authentication.accountId,
      action: "approve",
      decidedAt: at,
    })

    if (decision instanceof RecordRetirementReviewError) {
      return decision
    }

    if (decision instanceof Error || decision.guards.length === 0) {
      return new RecordRetirementReviewError("forbidden")
    }

    if (
      decision.actorAccountId !== authentication.accountId ||
      decision.caseId !== proposal.caseId ||
      decision.proposalDigest !== proposal.digest ||
      decision.taskKey !== target.task_key ||
      decision.round !== target.task_round ||
      decision.action !== "approve"
    ) {
      return new RecordRetirementReviewError("conflict")
    }

    const now = options.var.now()
    const technical = proof.assertions(now)

    if (technical instanceof Error) {
      return new RecordRetirementReviewError("forbidden")
    }

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: authentication.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemProposalReviewRead,
      targetType: "system:proposal",
      targetId: proposal.proposalId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({ required_permission_keys: ["system:procedure:read"] }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({
        number: proposal.number,
        digest: proposal.digest,
        plan_id: plan.id,
        plan_digest: value.plan.digest,
      }),
      occurredAt: now,
    })

    if (audit instanceof Error) {
      return new RecordRetirementReviewError("unavailable")
    }

    const guards = [...technical, ...decision.guards, caseGuard(now)]
    const recorded = await new OpenAuditWriter(this.c).append(audit, guards, guards)

    if (recorded instanceof Error) {
      return new RecordRetirementReviewError("conflict")
    }

    return {
      number: proposal.number,
      status: proposal.status,
      body: value.toReview(),
      decision_target: target,
      procedure: {
        key: proposal.procedureKey,
        revision: proposal.procedureRevision,
        title: proposal.title,
        decision_policy_json: proposal.decisionPolicyJson,
      },
    }
  }
}
