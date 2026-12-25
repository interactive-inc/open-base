import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import type { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentContentScanner } from "@open-base/core/system/attachment/domain/services/attachment-content-scanner.service"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"

type Props = Readonly<{
  scanner: AttachmentContentScanner
  attachment: AttachmentEntity
  content: AttachmentBytes
  at: Date
}>

/** 配備の検査器へ内容を渡し、結果を付けた添付を返す。検査器が例外を投げた、Errorを返した、判定を読めない時は failed にする。 */
export class AttachmentInspectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentEntity | SystemAttachmentError> {
    try {
      const result = await props.scanner.scan({
        attachmentId: props.attachment.id,
        contentType: props.attachment.contentType,
        byteSize: props.attachment.byteSize,
        plaintextSha256: props.attachment.plaintextSha256,
        content: props.content,
      })

      if (!(result instanceof Error) && ["clean", "infected"].includes(result.verdict)) {
        return props.attachment.moveScan(result.verdict, result.reasonCode ?? null, props.at)
      }
    } catch {
      // 検査器の内部の文言は残さず、実行できなかったことだけを記録する。
    }

    return props.attachment.moveScan("failed", "scanner_unavailable", props.at)
  }
}
