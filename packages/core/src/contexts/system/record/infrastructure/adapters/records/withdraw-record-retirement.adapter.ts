import { openSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"
import { openCancelSystemProcedure } from "@open-base/core/system/workflow/interface/operations/open-cancel-system-procedure"
import { prepareSystemReadAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-read-authorization"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { RecordRetirementDecisionContext } from "@open-base/core/system/record/configuration/record-retirement-decision-context"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import { RecordRetirementWithdrawalError } from "@open-base/core/system/record/application/records/errors"
import { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"

type Context = Pick<RecordRetirementDecisionContext, "env" | "var" | "source"> &
  SystemDatabaseContext
type Command = Readonly<{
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
  async execute(input: Command) {
    try {
      return await this.withdraw(input)
    } catch (cause) {
      return cause instanceof RecordRetirementWithdrawalError
        ? cause
        : new RecordRetirementWithdrawalError("unavailable", { cause })
    }
  }
  private async withdraw(input: Command) {
    const authentication = input.authentication
    if (authentication.machineCredentialId !== null)
      return new RecordRetirementWithdrawalError("forbidden")
    const at = this.c.var.now()
    const proof = await prepareSystemReadAuthorization({
      database: this.c.env.DB,
      authentication: authentication,
      at: at,
    })
    if (proof instanceof Error) return new RecordRetirementWithdrawalError("unavailable")
    if (proof === null) return new RecordRetirementWithdrawalError("forbidden")
    const assertions = proof.assertions(at)
    if (assertions instanceof Error) return new RecordRetirementWithdrawalError("forbidden")
    const reader = openSystemProposals({
      env: this.c.env,
      visibleCompletionOperationKeys: ["system.record.retire"],
    })
    const proposal = await reader.findByNumber(input.number)
    if (proposal instanceof Error) return new RecordRetirementWithdrawalError("unavailable")
    if (proposal === null) return new RecordRetirementWithdrawalError("not_found")
    if (proposal.createdByAccountId !== authentication.accountId)
      return new RecordRetirementWithdrawalError("forbidden")
    const value = await RecordRetirementProposalValue.restore(JSON.parse(proposal.bodyJson))
    if (
      value instanceof Error ||
      value.props.digest.toString() !== proposal.digest ||
      value.props.actorAccountId !== authentication.accountId
    )
      return new RecordRetirementWithdrawalError("unavailable")
    const source = value.props.plan.snapshot
    if (
      source.ownerContext !== this.c.source.ownerContext ||
      source.id !== this.c.source.planId ||
      source.sourceNamespace !== this.c.source.sourceNamespace
    )
      return new RecordRetirementWithdrawalError("not_found")
    if (
      proposal.status !== "pending" ||
      proposal.version !== input.proposalVersion ||
      proposal.digest !== input.proposalDigest
    )
      return new RecordRetirementWithdrawalError("conflict")
    const guard = await prepareSystemCaseReadGuard(this.c, {
      caseId: proposal.caseId,
      accountId: authentication.accountId,
      at,
    })
    if (guard instanceof Error) return new RecordRetirementWithdrawalError("unavailable")
    const current = await reader.findByNumber(proposal.number)
    if (
      current === null ||
      current instanceof Error ||
      current.caseId !== proposal.caseId ||
      current.digest !== proposal.digest ||
      current.status !== "pending"
    )
      return new RecordRetirementWithdrawalError("conflict")

    const audit = createAuditEvent({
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
    if (audit instanceof Error) return new RecordRetirementWithdrawalError("unavailable")
    const cancelled = await openCancelSystemProcedure(
      openSystemWorkflow({
        env: this.c.env,
        cancelGuards: [...assertions, guard(at)],
        cancelEffects: openAuditWriter(this.c).prepareAppend(audit),
      }),
    ).run({
      number: proposal.number,
      createdByAccountId: authentication.accountId,
      cancelledAt: at,
    })
    if (cancelled !== true) return new RecordRetirementWithdrawalError("conflict")
    return { status: "cancelled" }
  }
}
