import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"

/**
 * 添付の本体を返す応答。HTMLやSVGも預かるので、どの種類も開いた画面の中で動かさず、ファイルとして保存させる。種類を
 * `application/octet-stream` にそろえると、途中で圧縮されて大きさの見出しが消えることも無い。
 * 申告された元の種類は `x-attachment-content-type` で渡す。業務の記録に種類が無い添付も、受け取った側が見分けられる。
 */
export function toAttachmentResponse(
  attachment: Pick<AttachmentEntity, "fileName" | "contentType" | "byteSize">,
  content: AttachmentBytes,
): Response {
  return new Response(content, {
    status: 200,
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(attachment.byteSize),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store, no-transform",
      "x-attachment-content-type": attachment.contentType,
    },
  })
}
