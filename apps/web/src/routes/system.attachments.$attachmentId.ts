/** /attachments/:attachmentId */
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentReadGuardAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-read-guard.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import {
  SystemAttachmentInternalError,
  SystemAttachmentNotFoundError,
  SystemAttachmentNotPendingError,
  SystemAttachmentReadError,
  SystemAttachmentUnavailableError,
  SystemInvalidSessionError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"

/**
 * 紐づけ前の添付を、預けた本人だけが取り出す。業務レコードへ紐づいた後の閲覧は
 * 各業務context側の URL が親レコードの閲覧権限で認可する（System は業務の認可規則を知らない）。
 */
// @authorization owner - アップロード本人の未紐づけ添付に限定する
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const attachmentId = context.req.param("attachmentId") ?? ""

  if (attachmentId === "") {
    throw new SystemAttachmentNotFoundError()
  }

  const attachmentAdapter = new AttachmentAdapter(context)
  const row = await attachmentAdapter.findById(attachmentId)

  if (row instanceof Error) {
    throw new SystemAttachmentUnavailableError({ cause: row })
  }

  if (row === null || row.ownerAccountId !== context.var.userId) {
    throw new SystemAttachmentNotFoundError()
  }

  if (row.status !== "pending" && row.status !== "uploading") {
    throw new SystemAttachmentNotPendingError()
  }

  const content = await (async () => {
    if (row.wrappedDek === null || row.wrappedDekIv === null) {
      return new SystemAttachmentError("not_found", "attachment_erased", "この添付は消去済みです")
    }

    const registry = AttachmentKekRegistryValue.fromEnv(context.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const kek = registry.resolve(row.kekVersion)

    if (kek instanceof Error) {
      return kek
    }

    const attachmentObjectAdapter = new AttachmentObjectAdapter(context)
    const ciphertext = await attachmentObjectAdapter.get(context, row.objectKey)

    if (ciphertext instanceof Error) {
      return ciphertext
    }

    const plaintext = await kek.decrypt(ciphertext, {
      wrappedDek: row.wrappedDek,
      wrappedDekIv: row.wrappedDekIv,
      contentIv: row.contentIv,
      plaintextSha256: row.plaintextSha256,
      byteSize: row.byteSize,
    })

    if (plaintext instanceof Error) {
      return plaintext
    }

    return {
      id: row.id,
      fileName: row.fileName,
      contentType: row.contentType,
      byteSize: row.byteSize,
      content: plaintext,
    }
  })()

  if (content instanceof SystemAttachmentError) {
    throw new SystemAttachmentReadError({
      code: content.code,
      detail: content.message,
      unavailable: content.code === "attachment_storage_unconfigured",
      cause: content,
    })
  }

  if (content instanceof Error) {
    throw new SystemAttachmentInternalError({
      code: "attachment_read_failed",
      detail: "attachment read failed",
      cause: content,
    })
  }

  const authentication = context.var.bearerReadAuthentication
  const at = context.var.now()

  if (
    authentication === undefined ||
    authentication.accountId !== context.var.userId ||
    authentication.expiresAtMs <= Date.now()
  ) {
    throw new SystemInvalidSessionError()
  }

  const audit = SystemAuditEventValue.create(context.var.uuid(), {
    actorAccountId: context.var.userId,
    action: new SystemAuditActionValue({ name: "attachmentRead" }).value,
    targetType: "attachment",
    targetId: attachmentId,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: JSON.stringify({
      policy: "owner-unlinked",
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      machineCredentialId: authentication.machineCredentialId ?? null,
    }),
    beforeJson: null,
    afterJson: null,
    metadataJson: JSON.stringify({ sha256: row.plaintextSha256, byteSize: row.byteSize }),
    occurredAt: at,
  })

  if (audit instanceof Error) {
    throw new SystemAttachmentUnavailableError({ cause: audit })
  }

  const readGuard = new AttachmentReadGuardAdapter(context)
  const assertions = readGuard.build({
    attachment: row,
    authentication,
    at,
  })
  const systemAuditEventRepository = new SystemAuditWriter(context)
  const savedAudit = await systemAuditEventRepository.append(audit, [], assertions)

  if (savedAudit instanceof Error) {
    const rejection = AttachmentReadGuardAdapter.rejection(savedAudit)

    if (rejection === "actor") {
      throw new SystemInvalidSessionError()
    }
    if (rejection === "target") {
      throw new SystemAttachmentNotFoundError()
    }
    throw new SystemAttachmentUnavailableError({ cause: savedAudit })
  }

  return new Response(content.content, {
    status: 200,
    headers: {
      "content-type": content.contentType,
      "content-length": String(content.byteSize),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(content.fileName)}`,
      "cache-control": "no-store",
    },
  })
})
