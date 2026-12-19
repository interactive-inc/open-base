import { openStoreEncryptedAttachment } from "@open-base/core/system/attachment/interface/operations/open-store-encrypted-attachment"
import {
  RECORD_BINARY_CONTENT_TYPE,
  RECORD_CONTENT_MAX_SIZE,
} from "@open-base/core/system/attachment/domain/catalogs/records/record-payload-format.catalog"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-bytes.definition"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"
import { PreservedRecordPayloadValue } from "@open-base/core/system/record/domain/values/records/preserved-record-payload.value"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/configuration/system-context"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"

type Context = SystemDatabaseContext & SystemAttachmentStorageContext

type Command = Readonly<{
  source: unknown
  content: AttachmentBytes
  ownerAccountId: string
  now: Date
}>

/** 原記録と取得情報を可逆な形式で暗号化し、保全確定前の未紐付け本文を準備する。 */
export class StorePreservedRecordContent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(command: Command) {
    const source = PreservedRecordSourceValue.create(command.source)
    if (source instanceof Error) return source
    if (
      !Number.isSafeInteger(command.now.getTime()) ||
      Date.parse(source.props.capturedAt) > command.now.getTime() ||
      command.content.byteLength > RECORD_CONTENT_MAX_SIZE
    )
      return new Error("invalid record capture time or payload size")
    const record = await PreservedRecordPayloadValue.create(source, command.content)
    if (record instanceof Error) return record
    const payload = record.toBinary()
    if (payload instanceof Error) return payload
    const attachment = await openStoreEncryptedAttachment(this.c).run({
      ownerAccountId: command.ownerAccountId,
      fileName: "preserved-record.bin",
      contentType: RECORD_BINARY_CONTENT_TYPE,
      content: payload,
      now: command.now,
    })
    if (attachment instanceof Error) return attachment
    return { source, attachment }
  }
}
