import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/api/http/system/system-factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { AttachmentRangeValue } from "@open-base/core/system/attachment/domain/values/attachment-range.value"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import { AttachmentContentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-content.adapter"
import { SystemWorkEvidenceGuardAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-evidence-guard.adapter"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"

// @authorization service - 現在の参加資格・証拠の完全性・開示監査を確認して添付を渡す
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "param",
    z.object({ task: z.uuid().lowercase(), attachmentId: z.string().min(1).max(64) }),
  ),
  async (c) => {
    const { authorization, context } = await requireWorkAccess(c, "system:work:read")
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const parameters = c.req.valid("param")
    const workItem = await systemWorkItemRepository.findCurrent(authorization, parameters.task)
    if (workItem instanceof Error) {
      throw new SystemWorkItemHttpError(workItem)
    }
    if (workItem === null) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("not_found"))
    }
    const attachmentRepository = new AttachmentRepository(context)
    const attachment = await attachmentRepository.findById(parameters.attachmentId)
    if (attachment instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", attachment))
    }
    if (attachment === null || attachment.status !== "linked") {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("not_found"))
    }
    const workGuard = systemWorkItemRepository.prepareReadAssertion(
      authorization,
      workItem.commandId,
    )
    const evidence = new SystemWorkEvidenceGuardAdapter(context)
    const evidenceGuard = evidence.prepare({
      workItemId: parameters.task,
      attachment,
      now: context.var.now(),
    })
    const guards = [...context.var.revisions.access.guards, workGuard, evidenceGuard]
    const verified = await evidence.verify(guards)
    if (verified instanceof Error) {
      throw new SystemWorkItemHttpError(verified)
    }
    const range = AttachmentRangeValue.create({
      requested: c.req.header("range"),
      byteSize: attachment.byteSize,
    })
    if (range instanceof Error) {
      throw new SystemAttachmentReadError(range)
    }
    const audit = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: authorization.actor.accountId,
      action: new SystemAuditActionValue({ name: "systemWorkEvidenceRead" }).value,
      targetType: "system:work-item",
      targetId: parameters.task,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        actor: authorization.actor,
        authentication: authorization.authentication,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({
        attachmentId: attachment.id,
        sha256: attachment.plaintextSha256,
        byteSize: attachment.byteSize,
        ...(range.isPartial ? { range: range.contentRange } : {}),
        revision: workItem.revision,
      }),
      occurredAt: context.var.now(),
    })
    if (audit instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", audit))
    }
    const content = await new AttachmentContentAdapter(context).read({
      attachment,
      storage: c,
      range,
    })
    if (content instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", content))
    }
    const systemAuditEventRepository = new SystemAuditWriter(context)
    const saved = await systemAuditEventRepository.append(audit, guards, guards)
    if (saved instanceof Error) {
      content.cancel().catch(() => undefined)
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", saved))
    }
    return toAttachmentResponse(c, { attachment, range, content })
  },
)
