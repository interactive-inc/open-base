import { openSystemWorkflow } from "@open-base/core/system/workflow/interface/operations/open-system-workflow"
import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"
import { openCancelSystemProcedure } from "@open-base/core/system/workflow/interface/operations/open-cancel-system-procedure"
import { prepareSystemReadAuthorization } from "@open-base/core/system/authorization/interface/operations/prepare-system-read-authorization"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { RecordPreservationDecisionContext } from "@open-base/core/system/record/configuration/record-preservation-decision-context"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import { RecordPreservationWithdrawalError } from "@open-base/core/system/record/application/records/errors"
import { recordPreservationIntentSchema } from "@open-base/core/system/record/domain/schemas/records/record-preservation-input.schema"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"

type Context = Pick<RecordPreservationDecisionContext, "env" | "var" | "source"> &
  SystemDatabaseContext
type Command = Readonly<{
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
  async execute(input: Command) {
    try {
      return await this.withdraw(input)
    } catch (cause) {
      return cause instanceof RecordPreservationWithdrawalError
        ? cause
        : new RecordPreservationWithdrawalError("unavailable", { cause })
    }
  }
  private async withdraw(input: Command) {
    const authentication = input.authentication
    if (authentication.machineCredentialId !== null)
      return new RecordPreservationWithdrawalError("forbidden")
    const at = this.c.var.now()
    const proof = await prepareSystemReadAuthorization({
      database: this.c.env.DB,
      authentication: authentication,
      at: at,
    })
    if (proof instanceof Error) throw new RecordPreservationWithdrawalError("unavailable")
    if (proof === null) throw new RecordPreservationWithdrawalError("forbidden")
    const assertions = proof.assertions(at)
    if (assertions instanceof Error) throw new RecordPreservationWithdrawalError("forbidden")
    const reader = openSystemProposals({
      env: this.c.env,
      visibleCompletionOperationKeys: ["system.record.preserve"],
    })
    const proposal = await reader.findByNumber(input.number)
    if (proposal instanceof Error) throw new RecordPreservationWithdrawalError("unavailable")
    if (proposal === null) throw new RecordPreservationWithdrawalError("not_found")
    if (proposal.createdByAccountId !== authentication.accountId)
      throw new RecordPreservationWithdrawalError("forbidden")
    if (proposal.status !== "pending" || proposal.digest !== input.proposalDigest)
      throw new RecordPreservationWithdrawalError("conflict")
    const intent = recordPreservationIntentSchema.safeParse(JSON.parse(proposal.bodyJson))
    if (!intent.success) throw new RecordPreservationWithdrawalError("unavailable")
    const source = PreservedRecordSourceValue.create(intent.data.source)
    if (source instanceof Error) throw new RecordPreservationWithdrawalError("unavailable")
    if (
      source.props.ownerContext !== this.c.source.ownerContext ||
      source.props.recordKind !== this.c.source.recordKind ||
      source.props.recordId !== this.c.source.recordId ||
      source.props.sourceNamespace !== this.c.source.sourceNamespace
    )
      throw new RecordPreservationWithdrawalError("not_found")
    const guard = await prepareSystemCaseReadGuard(this.c, {
      caseId: proposal.caseId,
      accountId: authentication.accountId,
      at,
    })
    if (guard instanceof Error) throw new RecordPreservationWithdrawalError("unavailable")
    const current = await reader.findByNumber(proposal.number)
    if (
      current === null ||
      current instanceof Error ||
      current.caseId !== proposal.caseId ||
      current.digest !== proposal.digest ||
      current.status !== "pending"
    )
      throw new RecordPreservationWithdrawalError("conflict")

    const audit = createAuditEvent({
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
    if (audit instanceof Error) throw new RecordPreservationWithdrawalError("unavailable")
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
    if (cancelled !== true) throw new RecordPreservationWithdrawalError("conflict")
    return { status: "cancelled" }
  }
}
