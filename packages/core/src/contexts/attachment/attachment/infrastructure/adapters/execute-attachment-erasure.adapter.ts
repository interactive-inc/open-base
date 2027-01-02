import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentErasureError } from "@open-base/core/attachment/attachment/application/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/attachment/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentKeyDestructionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-key-destruction.adapter"
import { SystemAuditActionValue } from "@open-base/core/audit/audit/domain/values/system-audit-action.value"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { PrepareWorkflowExecution } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-execution"
import { PrepareWorkflowGrant } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-grant"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"

type AttachmentErasureExecution = Readonly<{
  kind: "destroyed" | "replayed"
  attachmentIds: ReadonlyArray<string>
}>

type Props = Readonly<{ proposal: SystemProposalView }>

/**
 * 承認済みの消去案件だけを、一回限りの実行許可を消費して実行する。実行できる人は入口が確かめる。
 * DEKの破棄、案件の実行済み化、破棄の監査を一つのD1 batchで確定し、どれかが失敗すれば何も残さない。だから、実行済みの
 * 案件は破棄を終えている。承認を経ない破棄の経路は持たない。
 */
export class ExecuteAttachmentErasureAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentErasureExecution | AttachmentErasureError> {
    const access = this.c.var.revisions.access
    const request = AttachmentErasureRequestValue.fromJson(props.proposal.bodyJson)

    if (request instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: request })
    }

    // 本文が消去の申請でも、ほかの操作のための承認では破棄しない。
    if (
      props.proposal.completionOperationKey !==
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
    ) {
      return new AttachmentErasureError("not_approved")
    }

    if (props.proposal.status === "executed") {
      return { kind: "replayed", attachmentIds: request.body.targetAttachmentIds }
    }

    if (props.proposal.status !== "approved") {
      return new AttachmentErasureError("not_approved")
    }

    const workflowCase = await new FindWorkflowCase(this.c).execute({
      caseId: props.proposal.caseId,
    })

    if (workflowCase instanceof Error || workflowCase === null) {
      return new AttachmentErasureError("unavailable", { cause: workflowCase })
    }

    const granted = new PrepareWorkflowGrant(this.c).execute({
      workflowCase,
      operationKey: AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
      grantedToAccountId: access.accountId,
      grantedAt: access.now,
      expiresAt: new Date(access.now.getTime() + 60_000),
    })

    const used =
      granted instanceof Error
        ? granted
        : new PrepareWorkflowExecution(this.c).execute({
            workflowCase: granted.workflowCase,
            operationKey: AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
            accountId: access.accountId,
            executedAt: access.now,
          })

    // 承認の証拠は承認済みの案件を見て確かめるので、案件を実行済みにするのは最後にする。
    const executed =
      used instanceof Error
        ? used
        : await new SaveWorkflowCase(this.c).execute({
            before: [
              ...access.guards,
              ...new AttachmentKeyDestructionAdapter(this.c).prepareDestroy({
                attachmentIds: request.body.targetAttachmentIds,
                erasedAt: access.now,
              }),
              ...access.audit({
                targetType: "system:attachment-erasure",
                targetId: request.body.requestId,
                action: new SystemAuditActionValue({ name: "systemAttachmentKeyDestroyed" }).value,
                after: {
                  requestId: request.body.requestId,
                  scope: request.body.scope,
                  attachmentIds: request.body.targetAttachmentIds,
                  erasedAt: access.now.toISOString(),
                },
                metadata: {
                  caseId: props.proposal.caseId,
                  number: props.proposal.number,
                  proposalDigest: props.proposal.digest,
                },
              }),
            ],
            statements: used.statements,
          })

    if (executed instanceof Error) {
      return new AttachmentErasureError(this.isPreserved(executed) ? "preserved" : "conflict", {
        cause: executed,
      })
    }

    return { kind: "destroyed", attachmentIds: request.body.targetAttachmentIds }
  }

  /** 保全のtriggerが止めた失敗か。原因の連鎖が循環しても止まる。 */
  private isPreserved(failure: Error): boolean {
    const visited = new Set<unknown>()

    for (
      let error: unknown = failure;
      error instanceof Error && !visited.has(error);
      error = error.cause
    ) {
      if (error.message.includes("attachment_preserved")) {
        return true
      }

      visited.add(error)
    }

    return false
  }
}
