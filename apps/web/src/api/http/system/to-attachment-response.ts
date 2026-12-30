import type { Context } from "hono"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import type { AttachmentRangeValue } from "@open-base/core/system/attachment/domain/values/attachment-range.value"

/**
 * 本体を応答へ渡す。途中で失敗したら、応答も途中で切る。
 *
 * `pipeTo` の先に自作の `WritableStream` を挟まない。受け取る側が途中でやめるたびに、渡しかけの列が片付かずに残る。
 */
async function send(
  content: ReadableStream<AttachmentBytes>,
  response: WritableStream<AttachmentBytes>,
): Promise<void> {
  const writer = response.getWriter()

  try {
    for await (const chunk of content) {
      await writer.write(chunk)
      // 返し終えた列は、ごみ集めを待たずに手放す。待つと、数十MBがたまるまで片付かない。
      chunk.buffer.transfer(0)
    }

    await writer.close()
  } catch (cause) {
    writer.abort(cause).catch(() => undefined)

    throw cause
  }
}

/**
 * 添付の本体を流して返す応答。HTMLやSVGも預かるので、どの種類も開いた画面の中で動かさず、ファイルとして保存させる。
 * 申告された元の種類は `x-attachment-content-type` で渡す。業務の記録に種類が無い添付も、受け取った側が見分けられる。
 *
 * 返している途中で本体が壊れていると分かったら、応答を途中で切る。大きさの決まった流れにして `content-length` を必ず付け、
 * 途中で圧縮されて見出しが消えないように種類を `application/octet-stream` にそろえるので、受け取った側は足りないと分かる。
 */
export function toAttachmentResponse(
  c: Pick<Context, "header" | "body"> &
    Readonly<{ var: Pick<SystemHonoEnv["Variables"], "auditContext"> }>,
  props: Readonly<{
    attachment: Pick<AttachmentEntity, "id" | "fileName" | "contentType">
    range: AttachmentRangeValue
    content: ReadableStream<AttachmentBytes>
  }>,
): Response {
  const body = new FixedLengthStream(props.range.length)

  send(props.content, body.writable).catch((cause: unknown) => {
    // 受け取る側が途中でやめた時は、本体の失敗ではないので記録しない。
    if (cause instanceof SystemAttachmentError) {
      console.error(
        JSON.stringify({
          event: "system_attachment_response_failed",
          attachment_id: props.attachment.id,
          request_id: c.var.auditContext.requestId,
          error: cause.code,
        }),
      )
    }
  })

  // 資格の確かめが先に付けた `no-store` は、返す応答に付けた見出しより優先されるので、ここで替える。
  c.header("cache-control", "private, no-store, no-transform")

  return c.body(body.readable, props.range.isPartial ? 206 : 200, {
    "accept-ranges": "bytes",
    "content-type": "application/octet-stream",
    "content-length": String(props.range.length),
    ...(props.range.isPartial ? { "content-range": props.range.contentRange } : {}),
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(props.attachment.fileName).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    "content-security-policy": "sandbox",
    "x-content-type-options": "nosniff",
    "x-attachment-content-type": props.attachment.contentType,
  })
}
