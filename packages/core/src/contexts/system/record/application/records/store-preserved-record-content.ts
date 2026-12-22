import type { Context } from "@open-base/core/lib/database/execution-context"
import type { OpenStoreEncryptedAttachment } from "@open-base/core/system/attachment/interface/operations/open-store-encrypted-attachment"
import {
  RECORD_BINARY_CONTENT_TYPE,
  RECORD_CONTENT_MAX_SIZE,
} from "@open-base/core/system/attachment/lib/attachments/record-payload-format"
import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachments/attachment-bytes.value"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"
import { PreservedRecordPayloadValue } from "@open-base/core/system/record/domain/values/records/preserved-record-payload.value"

type Deps = Readonly<{ attachments: OpenStoreEncryptedAttachment }>

type Props = Readonly<{
  /** 配備の保存先、鍵、検査器。 */
  storage: SystemAttachmentStorageContext & SystemAttachmentScanContext
  source: unknown
  content: AttachmentBytes
  ownerAccountId: string
  now: Date
}>

/** 原記録と取得情報を可逆な形式で暗号化し、保全確定前の未紐付け本文を準備する。 */
export class StorePreservedRecordContent {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const source = PreservedRecordSourceValue.create(props.source)

    if (source instanceof Error) {
      return source
    }

    if (
      !Number.isSafeInteger(props.now.getTime()) ||
      Date.parse(source.capturedAt) > props.now.getTime() ||
      props.content.byteLength > RECORD_CONTENT_MAX_SIZE
    ) {
      return new Error("invalid record capture time or payload size")
    }

    const record = await PreservedRecordPayloadValue.create(source, props.content)

    if (record instanceof Error) {
      return record
    }

    const payload = record.toBinary()

    if (payload instanceof Error) {
      return payload
    }

    const attachment = await this.deps.attachments.run(props.storage, {
      ownerAccountId: props.ownerAccountId,
      fileName: "preserved-record.bin",
      contentType: RECORD_BINARY_CONTENT_TYPE,
      content: payload,
      now: props.now,
    })

    if (attachment instanceof Error) {
      return attachment
    }

    return { source, attachment }
  }
}
