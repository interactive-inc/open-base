import { sourceRetirementFields } from "@open-base/core/system/record/lib/preservation/record-source-retirement-fields"
import { consumeExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/consume-execution-authorization"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { z } from "zod"
import type { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"

const identifier = z.string().trim().min(1).max(255)
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const snapshotSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    freezeId: z.uuid(),
    planId: z.uuid(),
    planDigest: digest,
    terminalReceiptId: z.uuid(),
    terminalReceiptDigest: digest,
    proposalId: identifier,
    proposalVersion: z.number().int().positive().safe(),
    proposalDigest: digest,
    caseId: identifier,
    executionAuthorizationId: identifier,
    actorAccountId: identifier,
    finalizedAt: z.iso.datetime(),
    auditEventId: z.uuid(),
  })
  .readonly()
type Props = z.output<typeof snapshotSchema>

/** 停止世代の撤去確定を承認版と検査終端へ固定する。原記録の削除は表さない。 */
export class RecordSourceRetirementEntity {
  readonly id
  readonly freezeId
  readonly planId
  readonly planDigest
  readonly terminalReceiptId
  readonly terminalReceiptDigest
  readonly proposalId
  readonly proposalVersion
  readonly proposalDigest
  readonly caseId
  readonly executionAuthorizationId
  readonly actorAccountId
  readonly finalizedAt
  readonly auditEventId

  private constructor(props: Props) {
    this.id = props.id
    this.freezeId = props.freezeId
    this.planId = props.planId
    this.planDigest = props.planDigest
    this.terminalReceiptId = props.terminalReceiptId
    this.terminalReceiptDigest = props.terminalReceiptDigest
    this.proposalId = props.proposalId
    this.proposalVersion = props.proposalVersion
    this.proposalDigest = props.proposalDigest
    this.caseId = props.caseId
    this.executionAuthorizationId = props.executionAuthorizationId
    this.actorAccountId = props.actorAccountId
    this.finalizedAt = props.finalizedAt
    this.auditEventId = props.auditEventId
    Object.freeze(this)
  }

  static create(
    input: Readonly<{
      id: string
      proposal: RecordRetirementProposalValue
      proposalId: string
      proposalVersion: number
      authorization: ExecutionAuthorizationSnapshot
      at: Date
      auditEventId: string
    }>,
  ): RecordSourceRetirementEntity | Error {
    const proposal = input.proposal
    const authorization = input.authorization

    if (
      authorization.operationKey !== "system.record.retire" ||
      authorization.grantedToAccountId !== proposal.actorAccountId ||
      authorization.proposalDigest !== proposal.digest.toString() ||
      input.at.getTime() < Date.parse(proposal.terminalReceipt.checkedAt)
    ) {
      return new Error("record retirement authorization differs")
    }

    const used = consumeExecutionAuthorizationSnapshot(
      authorization,
      proposal.digest.toString(),
      input.at,
    )

    if (used instanceof Error) {
      return used
    }

    return this.restore({
      id: input.id,
      freezeId: proposal.plan.freezeId,
      planId: proposal.plan.id,
      planDigest: proposal.plan.digest,
      terminalReceiptId: proposal.terminalReceipt.id,
      terminalReceiptDigest: proposal.terminalReceipt.digest,
      proposalId: input.proposalId,
      proposalVersion: input.proposalVersion,
      proposalDigest: proposal.digest.toString(),
      caseId: authorization.caseId,
      executionAuthorizationId: authorization.id,
      actorAccountId: authorization.grantedToAccountId,
      finalizedAt: input.at.toISOString(),
      auditEventId: input.auditEventId,
    })
  }

  static restore(input: unknown): RecordSourceRetirementEntity | Error {
    const parsed = snapshotSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    if (Date.parse(parsed.data.finalizedAt) < 0) {
      return new Error("record retirement time is invalid")
    }

    return new RecordSourceRetirementEntity(parsed.data)
  }

  audit(): SystemAuditEventProps | Error {
    return restoreAuditEvent({
      eventId: this.auditEventId,
      actorAccountId: this.actorAccountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordSourceRetired,
      targetType: "system:record-source-retirement",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        executionAuthorizationId: this.executionAuthorizationId,
      }),
      beforeJson: null,
      afterJson: JSON.stringify(sourceRetirementFields(this)),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(this.finalizedAt),
    })
  }
}
