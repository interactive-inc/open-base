import { SystemAuditActionValue } from "@open-base/core/audit/audit/domain/values/system-audit-action.value"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/api/http/system/system-factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireWorkAccess } from "@/api/http/work/require-work-access"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { AttachmentDisclosureAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-disclosure.adapter"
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
    const verified = await evidence.verify([
      ...context.var.revisions.access.guards,
      workGuard,
      evidenceGuard,
    ])
    if (verified instanceof Error) {
      throw new SystemWorkItemHttpError(verified)
    }
    const attachmentDisclosureAdapter = new AttachmentDisclosureAdapter(context)
    const read = await attachmentDisclosureAdapter.execute({
      attachment,
      storage: c,
      range: c.req.header("range"),
      audit: {
        targetType: "system:work-item",
        targetId: parameters.task,
        revision: workItem.revision,
        action: new SystemAuditActionValue({ name: "systemWorkEvidenceRead" }).value,
        metadata: { attachmentId: attachment.id },
      },
      guards: [workGuard, evidenceGuard],
    })
    if (read instanceof Error && read.kind !== "range_not_satisfiable") {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", read))
    }
    if (read instanceof Error) {
      throw new SystemAttachmentReadError(read)
    }
    return toAttachmentResponse(c, read)
  },
)
