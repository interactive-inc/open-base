/** /attachments/:attachmentId */
import { ReadUnlinkedAttachment } from "@open-base/core/system/attachment/interface/queries/read-unlinked-attachment"
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import { SystemAttachmentReadError, SystemInvalidSessionError } from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireAttachmentOwnerAccess } from "@/api/http/system/require-attachment-owner-access"
import { systemFactory } from "@/api/http/system/system-factory"

/**
 * 紐づけ前の添付を、預けた本人だけが取り出す。業務レコードへ紐づいた後の閲覧は
 * 各業務context側の URL が親レコードの閲覧権限で認可する（System は業務の認可規則を知らない）。
 */
// @authorization owner - アップロード本人の未紐づけ添付に限定する
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const access = await requireAttachmentOwnerAccess(context)
  const read = await new ReadUnlinkedAttachment(access).execute({
    attachmentId: context.req.param("attachmentId") ?? "",
    storage: context,
  })

  if (read instanceof Error) {
    if (new AuthorizationRecheckFailureValue({ cause: read }).rejects("read")) {
      throw new SystemInvalidSessionError()
    }

    throw new SystemAttachmentReadError(read)
  }

  return new Response(read.content, {
    status: 200,
    headers: {
      "content-type": read.attachment.contentType,
      "content-length": String(read.attachment.byteSize),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(read.attachment.fileName)}`,
      "cache-control": "no-store",
    },
  })
})
