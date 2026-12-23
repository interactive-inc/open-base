import type { Context } from "@open-base/core/lib/database/execution-context"
import { restoreExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/execution-authorization-snapshot"
import { ExecuteAuthorizedCase } from "@open-base/core/system/workflow/interface/operations/execute-authorized-case"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { createExecutionAuthorizationId } from "@open-base/core/system/workflow/lib/execution-authorization-id"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/system-read-authentication"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/system-feature-permission"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/errors"
import { AttachmentKeyDestructionAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-key-destruction.adapter"

type AttachmentErasureExecution = Readonly<{
  kind: "destroyed" | "replayed"
  requestId: string
  attachmentIds: ReadonlyArray<string>
}>

type Props = Readonly<{
  authentication: SystemReadAuthentication
  proposal: SystemProposalView
  executionGuards: ReadonlyArray<D1PreparedStatement>
  at: Date
}>

/**
 * 承認済みの消去案件だけを、一回限りの実行許可を消費して実行する。
 * DEKの破棄、案件の実行済み化、破棄の監査を一つのD1 batchで確定し、どれかが失敗すれば何も残さない。
 * 承認を経ない破棄の経路は持たない。
 */
export class ExecuteAttachmentErasureAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentErasureExecution | AttachmentErasureError> {
    try {
      return await this.run(props)
    } catch (cause) {
      return new AttachmentErasureError("unavailable", { cause })
    }
  }

  private async run(
    input: Parameters<ExecuteAttachmentErasureAdapter["execute"]>[0],
  ): Promise<AttachmentErasureExecution | AttachmentErasureError> {
    if (!Number.isSafeInteger(input.at.getTime())) {
      return new AttachmentErasureError("invalid")
    }

    if (
      input.proposal.completionOperationKey !==
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
    ) {
      return new AttachmentErasureError("not_found")
    }

    if (input.authentication.machineCredentialId !== null) {
      return new AttachmentErasureError("forbidden")
    }

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: input.authentication,
      at: input.at,
    })

    if (proof instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: proof })
    }

    if (
      proof === null ||
      !(
        proof.permissionKeys.has(SystemFeaturePermission.PERSONAL_DATA_ERASE.key) ||
        proof.permissionKeys.has("system:admin")
      )
    ) {
      return new AttachmentErasureError("forbidden")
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

    const destruction = new AttachmentKeyDestructionAdapter(this.c)

    if (input.proposal.status === "executed") {
      const recorded = await destruction.findDestructionAudit(request.body.requestId)

      if (recorded instanceof Error) {
        return new AttachmentErasureError("unavailable", { cause: recorded })
      }

      return recorded === null
        ? new AttachmentErasureError("conflict")
        : {
            kind: "replayed",
            requestId: request.body.requestId,
            attachmentIds: request.body.targetAttachmentIds,
          }
    }

    if (input.proposal.status !== "approved") {
      return new AttachmentErasureError("not_approved")
    }

    const technical = proof.assertions(input.at)

    if (technical instanceof Error) {
      return new AttachmentErasureError("forbidden")
    }

    const destroy = destruction.prepareDestroy({
      attachmentIds: request.body.targetAttachmentIds,
      erasedAt: input.at,
    })

    if (destroy instanceof Error) {
      return new AttachmentErasureError("invalid", { cause: destroy })
    }

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: input.authentication.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemAttachmentKeyDestroyed,
      targetType: "system:attachment-erasure",
      targetId: request.body.requestId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        caseId: input.proposal.caseId,
        number: input.proposal.number,
        proposalDigest: input.proposal.digest,
      }),
      beforeJson: null,
      afterJson: JSON.stringify({
        requestId: request.body.requestId,
        scope: request.body.scope,
        attachmentIds: request.body.targetAttachmentIds,
        erasedAt: input.at.toISOString(),
      }),
      metadataJson: null,
      occurredAt: input.at,
    })

    if (audit instanceof Error) {
      return new AttachmentErasureError("invalid", { cause: audit })
    }

    const authorization = restoreExecutionAuthorizationSnapshot({
      id: await createExecutionAuthorizationId("attachment-erasure", input.proposal.caseId),
      caseId: input.proposal.caseId,
      operationKey: AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
      proposalDigest: input.proposal.digest,
      grantedToAccountId: input.authentication.accountId,
      grantedAt: input.at,
      expiresAt: new Date(input.at.getTime() + 60_000),
      usedAt: null,
    })

    if (authorization instanceof Error) {
      return new AttachmentErasureError("unavailable", { cause: authorization })
    }

    const executed = await new ExecuteAuthorizedCase(this.c).execute({
      authorization,
      proposalDigest: authorization.proposalDigest,
      executedAt: input.at,
      operationStatements: [
        ...technical,
        ...input.executionGuards,
        ...destroy,
        ...new SystemAuditWriter(this.c).prepareAppend(audit),
      ],
    })

    if (executed instanceof Error) {
      return /attachment_preserved/.test(errorChainText(executed))
        ? new AttachmentErasureError("preserved", { cause: executed })
        : new AttachmentErasureError("conflict", { cause: executed })
    }

    return {
      kind: "destroyed",
      requestId: request.body.requestId,
      attachmentIds: request.body.targetAttachmentIds,
    }
  }
}

function errorChainText(error: Error): string {
  const messages: string[] = []
  const visited = new Set<unknown>()
  for (let current: unknown = error; current instanceof Error && !visited.has(current); ) {
    visited.add(current)
    messages.push(current.message)
    current = current.cause
  }
  return messages.join("\n")
}
