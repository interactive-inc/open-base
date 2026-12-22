import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachments/attachment-bytes.value"
import type {
  StoredAttachment,
  StoreEncryptedAttachmentAdapter,
} from "@open-base/core/system/attachment/infrastructure/adapters/attachments/store-encrypted-attachment.adapter"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { AttachmentContentService } from "@open-base/core/system/attachment/domain/services/attachment-content.service"
import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"

const attachmentContentService = new AttachmentContentService()

type Deps = Readonly<{ writer: StoreEncryptedAttachmentAdapter }>

type Props = Readonly<{
  /** 配備の保存先、鍵、検査器。 */
  storage: SystemAttachmentStorageContext & SystemAttachmentScanContext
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

  private static toViolationError(violation: string): Error {
    if (violation === "byte_size_exceeded") {
      return new SystemAttachmentError(
        "payload_too_large",
        "attachment_byte_size_exceeded",
        "添付が上限サイズを超えています",
      )
    }

    return new SystemAttachmentError(
      "validation",
      `attachment_${violation}`,
      "添付を受け付けられません",
    )
  }

  async execute(props: Props): Promise<StoredAttachment | Error> {
    const violation = attachmentContentService.validate({
      contentType: props.contentType,
      byteSize: props.content.byteLength,
      fileName: props.fileName,
    })

    if (violation !== null) {
      return StoreAttachment.toViolationError(violation)
    }

    return this.deps.writer.run(props.storage, omitKeys(props, ["storage"]))
  }
}
