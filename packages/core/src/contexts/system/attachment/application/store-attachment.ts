import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import type { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/store-encrypted-attachment.adapter"
import { AttachmentContentValue } from "@open-base/core/system/attachment/domain/values/attachment-content.value"
import type { AttachmentContentScanner } from "@open-base/core/system/attachment/domain/services/attachment-content-scanner.service"

type Deps = Readonly<{ writer: StoreEncryptedAttachmentAdapter }>

/** 配備の添付の保存先、鍵を包む鍵、検査器。保存先と鍵が未設定なら添付を扱わない。 */
type AttachmentStorage = Readonly<{
  var?: Readonly<{ attachmentScanner?: AttachmentContentScanner }>
  env: Readonly<{
    ATTACHMENTS?: R2Bucket
    ATTACHMENT_KEKS?: string
    ATTACHMENT_SCAN_NOT_CONFIGURED?: string
  }>
}>

type Props = Readonly<{
  /** 配備の保存先、鍵、検査器。 */
  storage: AttachmentStorage
  ownerAccountId: string
  fileName: string
  contentType: string
  content: AttachmentBytes
  now: Date
}>

/**
 * 添付を暗号化して保管する。行を先に予約してから本体を書き、最後に pending へ進めるため、
 * 途中で失敗しても object storage 側に行の無い孤児が残らない。
 */
export class StoreAttachment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): ReturnType<StoreEncryptedAttachmentAdapter["execute"]> {
    const content = AttachmentContentValue.create({
      contentType: props.contentType,
      byteSize: props.content.byteLength,
      fileName: props.fileName,
    })

    if (content instanceof Error) {
      return content
    }

    return this.deps.writer.execute(props)
  }
}
