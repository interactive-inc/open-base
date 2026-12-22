import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { RequireAttachmentContent } from "@open-base/core/system/attachment/interface/queries/require-attachment-content"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { RecordPreservationDecisionContext } from "@open-base/core/system/record/interface/ports/record-preservation-decision-context"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordPreservationReviewError } from "@open-base/core/system/record/application/records/errors"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"
import { recordPreservationIntentSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"

type OperationOptions = RecordPreservationDecisionContext & SystemAttachmentStorageContext
type Command = Readonly<{
  authentication: SystemReadAuthentication
  number: number
  includeOriginal: boolean
}>
type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  number: number
  includeOriginal: boolean
}>

/** 判断対象と原文を現在の資格で開示し、返却前に開示監査を確定する。 */
export class ReviewRecordPreservationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    try {
      return await this.review(props.options, props)
    } catch (cause) {
      return cause instanceof RecordPreservationReviewError
        ? cause
        : new RecordPreservationReviewError("unavailable", { cause })
    }
  }
  private async review(options: OperationOptions, input: Command) {
    const authentication = input.authentication

    if (authentication.machineCredentialId !== null) {
      return new RecordPreservationReviewError("forbidden")
    }

    const at = options.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      throw new RecordPreservationReviewError("unavailable")
    }

    if (proof === null || !proof.permissionKeys.has("system:procedure:read")) {
      throw new RecordPreservationReviewError("forbidden")
    }

    const technical = proof.assertions(at)

    if (technical instanceof Error) {
      throw new RecordPreservationReviewError("forbidden")
    }

    const query = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ["system.record.preserve"],
    })

    const proposal = await query.findByNumber(input.number)

    if (proposal instanceof Error) {
      throw new RecordPreservationReviewError("unavailable")
    }

    if (proposal === null) {
      throw new RecordPreservationReviewError("not_found")
    }

    const caseGuard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: proposal.caseId,
      accountId: authentication.accountId,
      at,
    })

    if (caseGuard instanceof Error) {
      throw new RecordPreservationReviewError("unavailable")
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
      throw new RecordPreservationReviewError("conflict")
    }

    const intent = recordPreservationIntentSchema.safeParse(JSON.parse(proposal.bodyJson))

    if (!intent.success) {
      throw new RecordPreservationReviewError("unavailable")
    }

    const source = PreservedRecordSourceValue.create(intent.data.source)

    if (source instanceof Error) {
      throw new RecordPreservationReviewError("unavailable")
    }

    if (
      source.ownerContext !== options.source.ownerContext ||
      source.recordKind !== options.source.recordKind ||
      source.recordId !== options.source.recordId ||
      source.sourceNamespace !== options.source.sourceNamespace
    ) {
      throw new RecordPreservationReviewError("not_found")
    }

    if (
      proposal.status !== "pending" ||
      proposal.currentTaskKey === null ||
      proposal.currentTaskRound === null
    ) {
      throw new RecordPreservationReviewError("conflict")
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

    if (decision instanceof RecordPreservationReviewError) {
      return decision
    }

    if (decision instanceof Error || decision.guards.length === 0) {
      return new RecordPreservationReviewError("forbidden")
    }

    if (
      decision.actorAccountId !== authentication.accountId ||
      decision.caseId !== proposal.caseId ||
      decision.proposalDigest !== proposal.digest ||
      decision.taskKey !== target.task_key ||
      decision.round !== target.task_round ||
      decision.action !== "approve"
    ) {
      return new RecordPreservationReviewError("conflict")
    }

    const prepareOriginal = async () => {
      if (!input.includeOriginal) {
        return null
      }

      const value = await RecordPreservationProposalValue.restore(JSON.parse(proposal.bodyJson))

      if (value instanceof Error || value.digest.toString() !== proposal.digest) {
        throw new RecordPreservationReviewError("unavailable")
      }

      const pending = value.toFinalization({
        uuid: this.c.var.uuid,
        actorAccountId: proposal.createdByAccountId,
        at: proposal.createdAt,
      })

      if (pending instanceof Error) {
        throw new RecordPreservationReviewError("unavailable")
      }

      const verified = await new VerifyPreservedRecordContentAdapter(this.c).execute({
        options,
        record: pending.record,
        expectedStatus: "pending",
      })

      if (verified instanceof Error) {
        throw new RecordPreservationReviewError("unavailable")
      }

      return {
        source: verified.payload.source.fields(),
        contentBase64: toBase64(new Uint8Array(verified.payload.content.toBytes())),
        guard: new RequireAttachmentContent(this.c).prepare(
          verified.attachment,
          options.var.now(),
          "pending",
        ),
      }
    }

    const original = await prepareOriginal()
    const now = options.var.now()
    const assertions = proof.assertions(now)

    if (assertions instanceof Error) {
      throw new RecordPreservationReviewError("forbidden")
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
        includes_original: original !== null,
      }),
      occurredAt: now,
    })

    if (audit instanceof Error) {
      throw new RecordPreservationReviewError("unavailable")
    }

    const guards = [
      ...assertions,
      ...decision.guards,
      caseGuard(now),
      ...(original === null ? [] : [original.guard]),
    ]

    const recorded = await new OpenAuditWriter(this.c).append(audit, guards, guards)

    if (recorded instanceof Error) {
      throw new RecordPreservationReviewError("conflict")
    }

    return {
      number: proposal.number,
      status: proposal.status,
      body: intent.data,
      original:
        original === null
          ? null
          : { source: original.source, contentBase64: original.contentBase64 },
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
