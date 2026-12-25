import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { systemFactory } from "@/api/http/system/system-factory"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization.adapter"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { SystemWorkEvidenceGuardAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-evidence-guard.adapter"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"

// @authorization service - 現在の参加資格・証拠の完全性・開示監査を確認して添付を渡す
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "param",
    z.object({ task: z.uuid().lowercase(), attachmentId: z.string().min(1).max(64) }),
  ),
  async (context) => {
    context.header("Cache-Control", "no-store")
    const systemWorkAuthorizationAdapter = new SystemWorkAuthorizationAdapter(context)
    const authorization = await systemWorkAuthorizationAdapter.authorize(
      context.var.bearerReadAuthentication,
      {
        permission: "system:work:read",
        stepUpToken: null,
      },
    )
    if (authorization instanceof Error) {
      throw new SystemWorkItemHttpError(authorization)
    }
    const systemWorkItemRepository = new SystemWorkItemRepository(context)
    const parameters = context.req.valid("param")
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
    if (
      attachment === null ||
      attachment.status !== "linked" ||
      attachment.wrappedDek === null ||
      attachment.wrappedDekIv === null
    ) {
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
    const initial = authorization.assertions()
    if (initial instanceof Error) {
      throw new SystemWorkItemHttpError(initial)
    }
    const verified = await evidence.verify([...initial, workGuard, evidenceGuard])
    if (verified instanceof Error) {
      throw new SystemWorkItemHttpError(verified)
    }
    const registry = AttachmentKekRegistryValue.fromEnv(context.env.ATTACHMENT_KEKS)
    if (registry instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", registry))
    }
    const kek = registry.resolve(attachment.kekVersion)
    if (kek instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", kek))
    }
    const attachmentObjectAdapter = new AttachmentObjectAdapter(context)
    const ciphertext = await attachmentObjectAdapter.get(context, attachment.objectKey)
    if (ciphertext instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", ciphertext))
    }
    const plaintext = await kek.decrypt(ciphertext, {
      wrappedDek: attachment.wrappedDek,
      wrappedDekIv: attachment.wrappedDekIv,
      contentIv: attachment.contentIv,
      plaintextSha256: attachment.plaintextSha256,
      byteSize: attachment.byteSize,
    })
    if (plaintext instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", plaintext))
    }
    const assertions = authorization.assertions()
    if (assertions instanceof Error) {
      throw new SystemWorkItemHttpError(assertions)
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
        revision: workItem.revision,
      }),
      occurredAt: context.var.now(),
    })
    if (audit instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", audit))
    }
    const systemAuditEventRepository = new SystemAuditWriter(context)
    const saved = await systemAuditEventRepository.append(
      audit,
      [...assertions, workGuard, evidenceGuard],
      [...assertions, workGuard, evidenceGuard],
    )
    if (saved instanceof Error) {
      throw new SystemWorkItemHttpError(new SystemWorkItemError("unavailable", saved))
    }
    return new Response(plaintext, {
      status: 200,
      headers: {
        "content-type": attachment.contentType,
        "content-length": String(attachment.byteSize),
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    })
  },
)
