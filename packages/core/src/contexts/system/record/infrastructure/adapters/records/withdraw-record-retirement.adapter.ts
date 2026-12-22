import { verificationPlanFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-plan-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { OpenCancelSystemProcedure } from "@open-base/core/system/workflow/interface/operations/open-cancel-system-procedure"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { RecordRetirementDecisionContext } from "@open-base/core/system/record/interface/ports/record-retirement-decision-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { RecordRetirementWithdrawalError } from "@open-base/core/system/record/application/records/errors"
import { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"

type OperationOptions = Pick<RecordRetirementDecisionContext, "env" | "var" | "source">
type Command = Readonly<{
  authentication: SystemReadAuthentication
  number: number
  proposalVersion: number
  proposalDigest: string
  reason: string
}>
type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  number: number
  proposalVersion: number
  proposalDigest: string
  reason: string
}>

/** 申請者の未完了提案だけを取り下げ、理由と取消を同時に保存する。 */
export class WithdrawRecordRetirementAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    try {
      return await this.withdraw(props.options, props)
    } catch (cause) {
      return cause instanceof RecordRetirementWithdrawalError
        ? cause
        : new RecordRetirementWithdrawalError("unavailable", { cause })
    }
  }
  private async withdraw(options: OperationOptions, input: Command) {
    const authentication = input.authentication

    if (authentication.machineCredentialId !== null) {
      return new RecordRetirementWithdrawalError("forbidden")
    }

    const at = options.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: at,
    })

    if (proof instanceof Error) {
      return new RecordRetirementWithdrawalError("unavailable")
    }

    if (proof === null) {
      return new RecordRetirementWithdrawalError("forbidden")
    }

    const assertions = proof.assertions(at)

    if (assertions instanceof Error) {
      return new RecordRetirementWithdrawalError("forbidden")
    }

    const reader = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ["system.record.retire"],
    })

    const proposal = await reader.findByNumber(input.number)

    if (proposal instanceof Error) {
      return new RecordRetirementWithdrawalError("unavailable")
    }

    if (proposal === null) {
      return new RecordRetirementWithdrawalError("not_found")
    }

    if (proposal.createdByAccountId !== authentication.accountId) {
      return new RecordRetirementWithdrawalError("forbidden")
    }

    const value = await RecordRetirementProposalValue.restore(JSON.parse(proposal.bodyJson))

    if (
      value instanceof Error ||
      value.digest.toString() !== proposal.digest ||
      value.actorAccountId !== authentication.accountId
    ) {
      return new RecordRetirementWithdrawalError("unavailable")
    }

    const source = verificationPlanFields(value.plan)

    if (
      source.ownerContext !== options.source.ownerContext ||
      source.id !== options.source.planId ||
      source.sourceNamespace !== options.source.sourceNamespace
    ) {
      return new RecordRetirementWithdrawalError("not_found")
    }

    if (
      proposal.status !== "pending" ||
      proposal.version !== input.proposalVersion ||
      proposal.digest !== input.proposalDigest
    ) {
      return new RecordRetirementWithdrawalError("conflict")
    }

    const guard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: proposal.caseId,
      accountId: authentication.accountId,
      at,
    })

    if (guard instanceof Error) {
      return new RecordRetirementWithdrawalError("unavailable")
    }

    const current = await reader.findByNumber(proposal.number)

    if (
      current === null ||
      current instanceof Error ||
      current.caseId !== proposal.caseId ||
      current.digest !== proposal.digest ||
      current.status !== "pending"
    ) {
      return new RecordRetirementWithdrawalError("conflict")
    }

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: authentication.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordRetirementWithdrawn,
      targetType: "system:case",
      targetId: proposal.caseId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({ relation: "applicant" }),
      beforeJson: JSON.stringify({ status: "pending" }),
      afterJson: JSON.stringify({ status: "cancelled" }),
      metadataJson: JSON.stringify({
        proposal_version: proposal.version,
        proposal_digest: proposal.digest,
        reason: input.reason,
      }),
      occurredAt: at,
    })

    if (audit instanceof Error) {
      return new RecordRetirementWithdrawalError("unavailable")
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
      return new RecordRetirementWithdrawalError("conflict")
    }

    return { status: "cancelled" }
  }
}
