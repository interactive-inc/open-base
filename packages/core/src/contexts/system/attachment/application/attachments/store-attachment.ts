import { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/store-encrypted-attachment.adapter"
import type {
  AttachmentStorageCommand,
  StoredAttachment,
} from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-storage.definition"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { validateAttachmentContent } from "@open-base/core/system/attachment/domain/policies/attachment-content.policy"
import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/configuration/system-context"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"

type Context = SystemDatabaseContext & SystemAttachmentStorageContext & SystemAttachmentScanContext

/**
 * 添付を暗号化して保管する。行を先に予約してから本体を書き、最後に pending へ進めるため、
 * 途中で失敗しても object storage 側に行の無い孤児が残らない。
 */
export class StoreAttachment {
  constructor(private readonly c: Context) {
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

  async run(command: AttachmentStorageCommand): Promise<StoredAttachment | Error> {
    const violation = validateAttachmentContent({
      contentType: command.contentType,
      byteSize: command.content.byteLength,
      fileName: command.fileName,
    })

    if (violation !== null) return StoreAttachment.toViolationError(violation)

    return new StoreEncryptedAttachmentAdapter(this.c).run(command)
  }
}
