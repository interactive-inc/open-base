import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachments/attachment-erasure-request.value"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/attachments/errors"

/** 消去申請への人の判断を、判断を保存するtransactionへ追記する監査文にする。 */
export class AttachmentErasureDecisionAuditAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  build(
    input: Readonly<{
      proposal: SystemProposalView
      actorAccountId: string
      representedAccountId: string
      action: "approve" | "reject" | "return"
      taskKey: string
      round: number
      decidedAt: Date
    }>,
  ): ReadonlyArray<D1PreparedStatement> | AttachmentErasureError {
    if (
      input.proposal.completionOperationKey !==
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
    ) {
      return new AttachmentErasureError("invalid")
    }

    let body: unknown

    try {
      body = JSON.parse(input.proposal.bodyJson)
    } catch (cause) {
      return new AttachmentErasureError("unavailable", { cause })
    }

    const request = AttachmentErasureRequestValue.restore(body)

    if (request instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: request })
    }

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: input.actorAccountId,
      action: SYSTEM_AUDIT_ACTIONS.systemAttachmentErasureDecided,
      targetType: "system:attachment-erasure",
      targetId: request.body.requestId,
      outcome: "succeeded",
      reasonCode: input.action,
      authorizationJson: JSON.stringify({ representedAccountId: input.representedAccountId }),
      beforeJson: null,
      afterJson: JSON.stringify({
        caseId: input.proposal.caseId,
        number: input.proposal.number,
        proposalDigest: input.proposal.digest,
        taskKey: input.taskKey,
        round: input.round,
        action: input.action,
      }),
      metadataJson: null,
      occurredAt: input.decidedAt,
    })

    if (audit instanceof Error) {
      return new AttachmentErasureError("invalid", { cause: audit })
    }

    return new SystemAuditWriter(this.c).prepareAppend(audit)
  }
}
