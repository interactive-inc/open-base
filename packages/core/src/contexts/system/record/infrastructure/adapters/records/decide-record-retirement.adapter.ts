import { verificationPlanFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-plan-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { DecideWorkflowTask } from "@open-base/core/system/workflow/interface/operations/decide-workflow-task"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { OpenSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import type { RecordRetirementDecisionContext } from "@open-base/core/system/record/interface/ports/record-retirement-decision-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordRetirementDecisionError } from "@open-base/core/system/record/application/records/errors"
import { VerifyRecordProcedureReplayAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-procedure-replay.adapter"
import { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"
import { VerifyRecordRetirementRetentionAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-retention.adapter"
import { VerifyRecordRetirementSourceAttachmentsAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-source-attachments.adapter"
import { VerifyRecordRetirementStorageKeysAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-storage-keys.adapter"

type OperationOptions = RecordRetirementDecisionContext
type Command = Readonly<{
  authentication: SystemReadAuthentication
  number: number
  action: "approve" | "reject"
  body: Readonly<{
    decision_target: Readonly<{
      proposal_version: number
      proposal_digest: string
      task_key: string
      task_round: number
    }>
    comment: string | null
  }>
}>
type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  number: number
  action: "approve" | "reject"
  body: Readonly<{
    decision_target: Readonly<{
      proposal_version: number
      proposal_digest: string
      task_key: string
      task_round: number
    }>
    comment: string | null
  }>
}>

/** 同じ人間・判断対象・コメントの再送だけを受理し、資格を再検査して判断する。 */
export class DecideRecordRetirementAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    try {
      return await this.decide(props.options, props)
    } catch (cause) {
      return new RecordRetirementDecisionError("unavailable", { cause })
    }
  }
  private async decide(options: OperationOptions, input: Command) {
    const authentication = input.authentication
    const action = input.action

    if (authentication.machineCredentialId !== null) {
      return new RecordRetirementDecisionError("forbidden")
    }

    const at = options.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      return new RecordRetirementDecisionError("unavailable")
    }

    if (proof === null || !proof.permissionKeys.has("system:procedure:read")) {
      return new RecordRetirementDecisionError("forbidden")
    }

    const technical = proof.assertions(at)

    if (technical instanceof Error) {
      return new RecordRetirementDecisionError("forbidden")
    }

    const query = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ["system.record.retire"],
    })

    const proposal = await query.findByNumber(input.number)

    if (proposal instanceof Error) {
      return new RecordRetirementDecisionError("unavailable")
    }

    if (proposal === null) {
      return new RecordRetirementDecisionError("not_found")
    }

    const value = await RecordRetirementProposalValue.restore(JSON.parse(proposal.bodyJson))

    if (
      value instanceof Error ||
      value.digest.toString() !== proposal.digest ||
      value.actorAccountId !== proposal.createdByAccountId
    ) {
      return new RecordRetirementDecisionError("unavailable")
    }

    const source = verificationPlanFields(value.plan)

    if (
      source.ownerContext !== options.source.ownerContext ||
      source.id !== options.source.planId ||
      source.sourceNamespace !== options.source.sourceNamespace
    ) {
      return new RecordRetirementDecisionError("not_found")
    }

    const prepareApproval = async (assertions: ReadonlyArray<D1PreparedStatement>) => {
      const context = {
        env: options.env,
        assertions,
        approvalTask: {
          caseId: proposal.caseId,
          taskKey: input.body.decision_target.task_key,
          round: input.body.decision_target.task_round,
        },
      }

      const target = { planId: source.id, planDigest: value.plan.digest }

      const retained = await new VerifyRecordRetirementRetentionAdapter(this.c).verify(
        context,
        target,
        options.var.now(),
      )

      if (retained instanceof Error) {
        return retained
      }

      if (
        retained.coverage.terminalReceiptId !== value.terminalReceipt.id ||
        retained.coverage.terminalReceiptDigest !== value.terminalReceipt.digest
      ) {
        return new Error("retirement receipt differs from approved target")
      }

      const originals = await new VerifyRecordRetirementSourceAttachmentsAdapter(this.c).verify(
        context,
        target,
      )

      if (originals instanceof Error) {
        return originals
      }

      const keys = await new VerifyRecordRetirementStorageKeysAdapter(this.c).verify(
        context,
        target,
      )

      if (keys instanceof Error) {
        return keys
      }

      return [...retained.assertions, ...originals.assertions, ...keys.assertions].filter(
        (statement) => !assertions.includes(statement),
      )
    }

    const approvalAssertions = async (assertions: ReadonlyArray<D1PreparedStatement>) => {
      const prepared = await prepareApproval(assertions)

      return prepared instanceof Error
        ? [
            new OpenTaskApprovalGuard(this.c)
              .withAuthorization({
                approvalTask: {
                  caseId: proposal.caseId,
                  taskKey: input.body.decision_target.task_key,
                  round: input.body.decision_target.task_round,
                },
              })
              .prepare(sql`SELECT json_extract('{}','record_retirement_approval_unavailable')`),
          ]
        : prepared
    }

    const body = input.body
    const target = body.decision_target

    if (
      proposal.version !== target.proposal_version ||
      proposal.digest !== target.proposal_digest
    ) {
      return new RecordRetirementDecisionError("conflict")
    }

    if (["pending", "approved", "executed", "rejected", "returned"].includes(proposal.status)) {
      const attestations = await query.listAttestations(proposal.caseId)

      if (attestations instanceof Error) {
        return new RecordRetirementDecisionError("unavailable")
      }

      const original = attestations.find(
        (attestation) =>
          attestation.actorAccountId === authentication.accountId &&
          attestation.taskKey === target.task_key &&
          attestation.round === target.task_round &&
          (attestation.action === action ||
            (action === "reject" && attestation.action === "return")) &&
          attestation.comment === body.comment,
      )

      if (original !== undefined) {
        const guard = await new RequireSystemCaseAccess(this.c).prepare({
          caseId: proposal.caseId,
          accountId: authentication.accountId,
          at: options.var.now(),
        })

        if (guard instanceof Error) {
          return new RecordRetirementDecisionError("unavailable")
        }

        const current = await query.findByNumber(proposal.number)

        if (
          current === null ||
          current instanceof Error ||
          current.proposalId !== proposal.proposalId ||
          current.status !== proposal.status ||
          current.currentTaskKey !== proposal.currentTaskKey ||
          current.currentTaskRound !== proposal.currentTaskRound
        ) {
          return new RecordRetirementDecisionError("conflict")
        }

        const now = options.var.now()
        const assertions = proof.assertions(now)

        if (assertions instanceof Error) {
          return new RecordRetirementDecisionError("forbidden")
        }

        const qualification = await options.prepareReplay({
          proposal,
          attestation: original,
          at: now,
        })

        if (qualification instanceof Error || qualification.guards.length === 0) {
          return new RecordRetirementDecisionError("forbidden")
        }

        const approvalGuards = await approvalAssertions([
          ...assertions,
          ...qualification.guards,
          guard(now),
        ])

        const verified = await new VerifyRecordProcedureReplayAdapter(this.c).execute({
          assertions: [...assertions, ...qualification.guards, guard(now), ...approvalGuards],
        })

        if (verified instanceof Error) {
          return new RecordRetirementDecisionError("conflict")
        }

        return { status: proposal.status === "executed" ? "approved" : proposal.status }
      }

      if (proposal.status !== "pending") {
        return new RecordRetirementDecisionError("forbidden")
      }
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
      action,
      decidedAt: at,
    })

    if (decision instanceof RecordRetirementDecisionError) {
      return decision
    }

    if (decision instanceof Error || decision.guards.length === 0) {
      return new RecordRetirementDecisionError("forbidden")
    }

    if (
      decision.actorAccountId !== authentication.accountId ||
      decision.caseId !== proposal.caseId ||
      decision.proposalDigest !== proposal.digest ||
      decision.taskKey !== target.task_key ||
      decision.round !== target.task_round ||
      (action === "approve"
        ? decision.action !== "approve"
        : !["reject", "return"].includes(decision.action))
    ) {
      return new RecordRetirementDecisionError("conflict")
    }

    const approvalGuards = await approvalAssertions([...technical, ...decision.guards])

    const writer = new OpenSystemWorkflow(this.c).withGuards({
      decisionGuards: [...technical, ...decision.guards],
      approvalGuards: [...(decision.approvalGuards ?? []), ...approvalGuards],
    })

    const command = { ...decision, comment: body.comment, decidedAt: at }

    if (!["approve", "reject", "return"].includes(decision.action)) {
      return new RecordRetirementDecisionError("unavailable")
    }

    const approved = await new DecideWorkflowTask(this.c).execute({
      writer,
      action: decision.action,
      command,
    })

    if (approved instanceof Error) {
      return new RecordRetirementDecisionError("conflict")
    }

    return { status: approved.caseStatus }
  }
}
