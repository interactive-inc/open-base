import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { OpenCancelSystemProcedure } from "@open-base/core/system/workflow/interface/operations/open-cancel-system-procedure"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { RecordPreservationDecisionContext } from "@open-base/core/system/record/interface/ports/record-preservation-decision-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordPreservationWithdrawalError } from "@open-base/core/system/record/application/records/errors"
import { recordPreservationIntentSchema } from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"

type OperationOptions = Pick<RecordPreservationDecisionContext, "env" | "var" | "source">
type Command = Readonly<{
  authentication: SystemReadAuthentication
  number: number
  proposalDigest: string
  reason: string
}>
type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  number: number
  proposalDigest: string
  reason: string
}>

/** 申請者の未完了提案だけを取り下げ、理由と取消を同時に保存する。 */
export class WithdrawRecordPreservationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    try {
      return await this.withdraw(props.options, props)
    } catch (cause) {
      return cause instanceof RecordPreservationWithdrawalError
        ? cause
        : new RecordPreservationWithdrawalError("unavailable", { cause })
    }
  }
  private async withdraw(options: OperationOptions, input: Command) {
    const authentication = input.authentication

    if (authentication.machineCredentialId !== null) {
      return new RecordPreservationWithdrawalError("forbidden")
    }

    const at = options.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      throw new RecordPreservationWithdrawalError("unavailable")
    }

    if (proof === null) {
      throw new RecordPreservationWithdrawalError("forbidden")
    }

    const assertions = proof.assertions(at)

    if (assertions instanceof Error) {
      throw new RecordPreservationWithdrawalError("forbidden")
    }

    const reader = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ["system.record.preserve"],
    })

    const proposal = await reader.findByNumber(input.number)

    if (proposal instanceof Error) {
      throw new RecordPreservationWithdrawalError("unavailable")
    }

    if (proposal === null) {
      throw new RecordPreservationWithdrawalError("not_found")
    }

    if (proposal.createdByAccountId !== authentication.accountId) {
      throw new RecordPreservationWithdrawalError("forbidden")
    }

    if (proposal.status !== "pending" || proposal.digest !== input.proposalDigest) {
      throw new RecordPreservationWithdrawalError("conflict")
    }

    const intent = recordPreservationIntentSchema.safeParse(JSON.parse(proposal.bodyJson))

    if (!intent.success) {
      throw new RecordPreservationWithdrawalError("unavailable")
    }

    const source = PreservedRecordSourceValue.create(intent.data.source)

    if (source instanceof Error) {
      throw new RecordPreservationWithdrawalError("unavailable")
    }

    if (
      source.ownerContext !== options.source.ownerContext ||
      source.recordKind !== options.source.recordKind ||
      source.recordId !== options.source.recordId ||
      source.sourceNamespace !== options.source.sourceNamespace
    ) {
      throw new RecordPreservationWithdrawalError("not_found")
    }

    const guard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: proposal.caseId,
      accountId: authentication.accountId,
      at,
    })

    if (guard instanceof Error) {
      throw new RecordPreservationWithdrawalError("unavailable")
    }

    const current = await reader.findByNumber(proposal.number)

    if (
      current === null ||
      current instanceof Error ||
      current.caseId !== proposal.caseId ||
      current.digest !== proposal.digest ||
      current.status !== "pending"
    ) {
      throw new RecordPreservationWithdrawalError("conflict")
    }

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: authentication.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordPreservationWithdrawn,
      targetType: "system:case",
      targetId: proposal.caseId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({ relation: "applicant" }),
      beforeJson: JSON.stringify({ status: "pending" }),
      afterJson: JSON.stringify({ status: "cancelled" }),
      metadataJson: JSON.stringify({
        proposal_digest: proposal.digest,
        reason: input.reason,
      }),
      occurredAt: at,
    })

    if (audit instanceof Error) {
      throw new RecordPreservationWithdrawalError("unavailable")
    }

    const cancelled = await new OpenCancelSystemProcedure(this.c, {
      writer: new OpenSystemWorkflow(this.c).withGuards({
        cancelGuards: [...assertions, guard(at)],
        cancelEffects: new OpenAuditWriter(this.c).prepareAppend(audit),
      }),
    }).execute({
      number: proposal.number,
      createdByAccountId: authentication.accountId,
      cancelledAt: at,
    })

    if (cancelled !== true) {
      throw new RecordPreservationWithdrawalError("conflict")
    }

    return { status: "cancelled" }
  }
}
