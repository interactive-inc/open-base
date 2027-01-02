/** /attachments */
import { AuthorizationRecheckFailureValue } from "@open-base/core/access/authorization/domain/values/authorization-recheck-failure.value"
import { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"
import { AttachmentInspectionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-inspection.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { StoreAttachment } from "@open-base/core/attachment/attachment/application/store-attachment"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import {
  SystemAttachmentInternalError,
  SystemAttachmentLengthRequiredError,
  SystemAttachmentUnavailableError,
  SystemAttachmentValidationError,
  SystemInvalidSessionError,
} from "@/api/http/system/errors"
import { requireAttachmentOwnerAccess } from "@/api/http/system/require-attachment-owner-access"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization authenticated - ログインしていれば自分の添付を預けられる。業務レコードへの紐づけは各業務contextが認可する
/**
 * POST /attachments?file_name=... — 要求の本体をそのまま暗号化して預け、pending の attachment_id を返す。
 * 種類は `Content-Type`、大きさは `Content-Length` で受け取る。大きさは暗号化の前に要るので、無ければ断る。
 * 本体を溜めずに流すので、要求の本体の大きさに上限を設けない。
 */
export const POST = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const byteSize = context.req.header("content-length")

  if (byteSize === undefined) {
    throw new SystemAttachmentLengthRequiredError()
  }

  const access = requireAttachmentOwnerAccess(context)
  const attachments = new AttachmentRepository(access)
  const storeAttachment = new StoreAttachment(access, {
    attachments,
    contents: new AttachmentContentAdapter(access),
    inspection: new AttachmentInspectionAdapter(access),
  })
  const stored = await storeAttachment.execute({
    storage: {
      env: context.env,
      var: { attachmentScanner: context.var.attachmentScanner },
    },
    ownerAccountId: context.var.userId,
    fileName: context.req.query("file_name") ?? "",
    contentType: context.req.header("content-type") ?? "",
    byteSize: Number(byteSize),
    content: context.req.raw.body ?? new Blob().stream(),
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
