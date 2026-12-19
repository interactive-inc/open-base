import { openVerifyAttachmentContent } from "@/contexts/system/attachments/interface/operations/open-verify-attachment-content"
import { openAttachmentLookup } from "@/contexts/system/attachments/interface/operations/open-attachment-lookup"
import { RECORD_BINARY_CONTENT_TYPE } from "@/contexts/system/attachments/domain/catalogs/records/record-payload-format.catalog"
import type { SystemAttachmentStorageContext } from "@/contexts/system/identity/configuration/system-context"
import type { SystemDatabaseContext } from "@/lib/database/execution-context"
import type { PreservedRecordEntity } from "@/contexts/system/records/domain/entities/preserved-record.entity"
import { PreservedRecordPayloadValue } from "@/contexts/system/records/domain/values/records/preserved-record-payload.value"

type Context = SystemDatabaseContext & SystemAttachmentStorageContext

/** 暗号化された保全本文を読み戻し、原記録と取得情報の一致を検証する。 */
export class VerifyPreservedRecordContentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(record: PreservedRecordEntity, expectedStatus: "pending" | "linked") {
    const attachment = await openAttachmentLookup(this.c).findById(record.snapshot.attachmentId)
    if (attachment instanceof Error) return attachment
    if (
      !attachment ||
      attachment.status !== expectedStatus ||
      attachment.ownerAccountId !== record.snapshot.actorAccountId ||
      (attachment.contentType !== "application/vnd.record-preservation+json" &&
        attachment.contentType !== RECORD_BINARY_CONTENT_TYPE) ||
      attachment.plaintextSha256 !== record.snapshot.attachmentDigest ||
      attachment.createdAt.getTime() > Date.parse(record.snapshot.finalizedAt) ||
      attachment.wrappedDek === null ||
      attachment.wrappedDekIv === null
    )
      return new Error("prepared record attachment is unavailable or mismatched")
    const bytes = await openVerifyAttachmentContent(this.c).execute(attachment, expectedStatus)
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
