import type { Context } from "@open-base/core/lib/database/execution-context"
import { DecideWorkflowTask } from "@open-base/core/system/workflow/interface/operations/decide-workflow-task"
import { OpenSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import type { RecordPreservationDecisionContext } from "@open-base/core/system/record/interface/ports/record-preservation-decision-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordPreservationDecisionError } from "@open-base/core/system/record/application/records/errors"
import { VerifyRecordProcedureReplayAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-procedure-replay.adapter"
import { recordPreservationIntentSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"

type OperationOptions = RecordPreservationDecisionContext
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
export class DecideRecordPreservationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    try {
      return await this.decide(props.options, props)
    } catch (cause) {
      return new RecordPreservationDecisionError("unavailable", { cause })
    }
  }
  private async decide(options: OperationOptions, input: Command) {
    const authentication = input.authentication
    const action = input.action

    if (authentication.machineCredentialId !== null) {
      return new RecordPreservationDecisionError("forbidden")
    }

    const at = options.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      return new RecordPreservationDecisionError("unavailable")
    }

    if (proof === null) {
      return new RecordPreservationDecisionError("forbidden")
    }

    const technical = proof.assertions(at)

    if (technical instanceof Error) {
      return new RecordPreservationDecisionError("forbidden")
    }

    const query = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ["system.record.preserve"],
    })

    const proposal = await query.findByNumber(input.number)

    if (proposal instanceof Error) {
      return new RecordPreservationDecisionError("unavailable")
    }

    if (proposal === null) {
      return new RecordPreservationDecisionError("not_found")
    }

    const intent = recordPreservationIntentSchema.safeParse(JSON.parse(proposal.bodyJson))

    if (!intent.success) {
      return new RecordPreservationDecisionError("unavailable")
    }

    const source = PreservedRecordSourceValue.create(intent.data.source)

    if (source instanceof Error) {
      return new RecordPreservationDecisionError("unavailable")
    }

    if (
      source.ownerContext !== options.source.ownerContext ||
      source.recordKind !== options.source.recordKind ||
      source.recordId !== options.source.recordId ||
      source.sourceNamespace !== options.source.sourceNamespace
    ) {
      return new RecordPreservationDecisionError("not_found")
    }

    const body = input.body
    const target = body.decision_target

    if (
      proposal.version !== target.proposal_version ||
      proposal.digest !== target.proposal_digest
    ) {
      return new RecordPreservationDecisionError("conflict")
    }

    if (["pending", "approved", "executed", "rejected", "returned"].includes(proposal.status)) {
      const attestations = await query.listAttestations(proposal.caseId)

      if (attestations instanceof Error) {
        return new RecordPreservationDecisionError("unavailable")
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
          return new RecordPreservationDecisionError("unavailable")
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
          return new RecordPreservationDecisionError("conflict")
        }

        const now = options.var.now()
        const assertions = proof.assertions(now)

        if (assertions instanceof Error) {
          return new RecordPreservationDecisionError("forbidden")
        }

        const verified = await new VerifyRecordProcedureReplayAdapter(this.c).execute({
          assertions: [...assertions, guard(now)],
        })

        if (verified instanceof Error) {
          return new RecordPreservationDecisionError("conflict")
        }

        return { status: proposal.status === "executed" ? "approved" : proposal.status }
      }

      if (proposal.status !== "pending") {
        return new RecordPreservationDecisionError("forbidden")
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

    if (decision instanceof RecordPreservationDecisionError) {
      return decision
    }

    if (decision instanceof Error || decision.guards.length === 0) {
      return new RecordPreservationDecisionError("forbidden")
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
      return new RecordPreservationDecisionError("conflict")
    }

    const writer = new OpenSystemWorkflow(this.c).withGuards({
      decisionGuards: [...technical, ...decision.guards],
      approvalGuards: decision.approvalGuards,
    })

    const command = { ...decision, comment: body.comment, decidedAt: at }

    if (!["approve", "reject", "return"].includes(decision.action)) {
      return new RecordPreservationDecisionError("unavailable")
    }

    const approved = await new DecideWorkflowTask(this.c).execute({
      writer,
      action: decision.action,
      command,
    })

    if (approved instanceof Error) {
      return new RecordPreservationDecisionError("conflict")
    }

    return { status: approved.caseStatus }
  }
}
