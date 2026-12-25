import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachment-erasure-request.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"

type Props = Readonly<{
  proposal: SystemProposalView
  action: "approve" | "reject" | "return"
  taskKey: string
  round: number
}>

/** 消去の申請への人の判断を、判断を保存するtransactionへ足す監査の文にする。 */
export class AttachmentErasureDecisionAuditAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  build(props: Props): ReadonlyArray<D1PreparedStatement> | AttachmentErasureError {
    const request = AttachmentErasureRequestValue.fromJson(props.proposal.bodyJson)

    if (request instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: request })
    }

    return this.c.var.revisions.access.audit({
      targetType: "system:attachment-erasure",
      targetId: request.body.requestId,
      action: new SystemAuditActionValue({ name: "systemAttachmentErasureDecided" }).value,
      reasonCode: props.action,
      after: {
        caseId: props.proposal.caseId,
        number: props.proposal.number,
        proposalDigest: props.proposal.digest,
        taskKey: props.taskKey,
        round: props.round,
        action: props.action,
      },
    })
  }
}
