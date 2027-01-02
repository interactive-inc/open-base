import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import type { AttachmentContentScanner } from "@open-base/core/attachment/attachment/domain/services/attachment-content-scanner.service"
import { AttachmentRangeValue } from "@open-base/core/attachment/attachment/domain/values/attachment-range.value"
import { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"

type Props = Readonly<{
  scanner: AttachmentContentScanner
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  attachment: AttachmentEntity
  at: Date
}>

/**
 * 預かった本体を読み、配備の検査器へ流して、結果を付けた添付を返す。本体を読み始められなければ、その失敗を返す。
 * 検査器が例外を投げた、Errorを返した、判定を読めない時は failed にする。
 */
export class AttachmentInspectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentEntity | Error> {
    const content = await new AttachmentContentAdapter(this.c).read({
      attachment: props.attachment,
      storage: props.storage,
      range: AttachmentRangeValue.whole(props.attachment.byteSize),
    })

    if (content instanceof Error) {
      return content
    }

    try {
      const result = await props.scanner.scan({
        attachmentId: props.attachment.id,
        contentType: props.attachment.contentType,
        byteSize: props.attachment.byteSize,
        plaintextSha256: props.attachment.plaintextSha256,
        content,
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
