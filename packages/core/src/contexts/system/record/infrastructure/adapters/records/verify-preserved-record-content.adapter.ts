import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenVerifyAttachmentContent } from "@open-base/core/system/attachment/interface/operations/open-verify-attachment-content"
import { OpenAttachmentLookup } from "@open-base/core/system/attachment/interface/operations/open-attachment-lookup"
import { RECORD_BINARY_CONTENT_TYPE } from "@open-base/core/system/attachment/lib/attachments/record-payload-format"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordPayloadValue } from "@open-base/core/system/record/domain/values/records/preserved-record-payload.value"

type OperationOptions = SystemAttachmentStorageContext

/** 暗号化された保全本文を読み戻し、原記録と取得情報の一致を検証する。 */
export class VerifyPreservedRecordContentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    options: OperationOptions,
    record: PreservedRecordEntity,
    expectedStatus: "pending" | "linked",
  ) {
    const attachment = await new OpenAttachmentLookup(this.c).findById(record.attachmentId)
    if (attachment instanceof Error) return attachment
    if (
      !attachment ||
      attachment.status !== expectedStatus ||
      attachment.ownerAccountId !== record.actorAccountId ||
      (attachment.contentType !== "application/vnd.record-preservation+json" &&
        attachment.contentType !== RECORD_BINARY_CONTENT_TYPE) ||
      attachment.plaintextSha256 !== record.attachmentDigest ||
      attachment.createdAt.getTime() > Date.parse(record.finalizedAt) ||
      attachment.wrappedDek === null ||
      attachment.wrappedDekIv === null
    )
      return new Error("prepared record attachment is unavailable or mismatched")
    const bytes = await new OpenVerifyAttachmentContent(this.c)
      .forStorage(options)
      .execute(attachment, expectedStatus)
    if (bytes instanceof Error) return bytes
    const payload = await PreservedRecordPayloadValue.restore(
      bytes,
      record.source,
      attachment.contentType === RECORD_BINARY_CONTENT_TYPE ? "binary" : "json",
    )
    if (payload instanceof Error) return payload
    return Object.freeze({ attachment, payload })
  }
}
