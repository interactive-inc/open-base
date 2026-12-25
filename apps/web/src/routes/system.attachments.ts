/** /attachments */
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import { AttachmentInspectionAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-inspection.adapter"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import { StoreAttachment } from "@open-base/core/system/attachment/application/store-attachment"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import {
  SystemAttachmentFileRequiredError,
  SystemAttachmentInternalError,
  SystemAttachmentUnavailableError,
  SystemAttachmentValidationError,
  SystemInvalidSessionError,
} from "@/api/http/system/errors"
import { requireAttachmentOwnerAccess } from "@/api/http/system/require-attachment-owner-access"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization authenticated - ログインしていれば自分の添付を預けられる。業務レコードへの紐づけは各業務contextが認可する
/** POST /attachments — 添付を暗号化して預け、pending の attachment_id を返す */
export const POST = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const form = await context.req.parseBody()

  if (!(form.file instanceof File)) {
    throw new SystemAttachmentFileRequiredError()
  }

  const access = await requireAttachmentOwnerAccess(context)
  const attachments = new AttachmentRepository(access)
  const storeAttachment = new StoreAttachment(access, {
    attachments,
    objects: new AttachmentObjectAdapter(access),
    inspection: new AttachmentInspectionAdapter(access),
  })
  const stored = await storeAttachment.execute({
    storage: {
      env: context.env,
      var: { attachmentScanner: context.var.attachmentScanner },
    },
    ownerAccountId: context.var.userId,
    fileName: form.file.name,
    contentType: form.file.type,
    content: new Uint8Array(await form.file.arrayBuffer()),
    now: context.var.now(),
  })

  if (new AuthorizationRecheckFailureValue({ cause: stored }).rejects("read")) {
    throw new SystemInvalidSessionError()
  }

  if (stored instanceof SystemAttachmentError) {
    if (stored.kind === "unavailable") {
      throw new SystemAttachmentUnavailableError({
        code: stored.code,
        detail: stored.message,
        cause: stored,
      })
    }

    if (stored.kind === "unexpected") {
      throw new SystemAttachmentInternalError({
        code: stored.code,
        detail: stored.message,
        cause: stored,
      })
    }

    throw new SystemAttachmentValidationError({
      code: stored.code,
      detail: stored.message,
      payloadTooLarge: stored.kind === "payload_too_large",
      cause: stored,
    })
  }

  if (stored instanceof Error) {
    throw new SystemAttachmentInternalError({
      code: "attachment_store_failed",
      detail: "attachment store failed",
      cause: stored,
    })
  }

  return context.json(
    {
      id: stored.id,
      file_name: stored.fileName,
      content_type: stored.contentType,
      byte_size: stored.byteSize,
      sha256: stored.plaintextSha256,
      status: "pending",
      scan_status: stored.scanState,
      created_at: stored.createdAt.toISOString(),
    },
    201,
  )
})
