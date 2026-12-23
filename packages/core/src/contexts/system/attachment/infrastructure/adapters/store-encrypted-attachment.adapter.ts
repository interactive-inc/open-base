import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  RECORD_BINARY_CONTENT_TYPE,
  RECORD_BINARY_MAX_SIZE,
} from "@open-base/core/system/attachment/lib/record-payload-format"
import { encryptAttachment } from "@open-base/core/system/attachment/lib/encrypt-attachment"
import { AttachmentKekRegistry } from "@open-base/core/system/attachment/lib/attachment-kek-registry"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import {
  ATTACHMENT_MAX_BYTE_SIZE,
  ATTACHMENT_MAX_FILE_NAME_LENGTH,
} from "@open-base/core/system/attachment/lib/attachment-content-constants"
import type { AttachmentScanState } from "@open-base/core/system/attachment/lib/attachment-scan"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-scan.adapter"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/services/attachment-scan.service"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/lib/attachment-content-scanner"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/lib/system-context"

const attachmentScanPolicy = new AttachmentScanPolicy()

type Props = Readonly<{
  /** 配備の保存先、鍵、検査器。 */
  storage: SystemAttachmentStorageContext & SystemAttachmentScanContext
  ownerAccountId: string
  fileName: string
  contentType: string
  content: AttachmentBytes
  now: Date
}>

export type StoredAttachment = Readonly<{
  id: string
  fileName: string
  contentType: string
  byteSize: number
  plaintextSha256: string
  createdAt: Date
  /** 預けた時点の内容の検査の状態。clean か unscanned になるまで取り出しと紐付けを拒否する。 */
  scan: AttachmentScanState
}>

/**
 * 内容種別を所有側で検査したデータを、予約行・暗号文・未紐付け状態の順で保存し、最後に内容を検査する。
 * 検査の記録に失敗しても添付は pending の検査のまま残り、取り出しと紐付けを拒否する。
 */
export class StoreEncryptedAttachmentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<StoredAttachment | Error> {
    if (
      props.content.byteLength <= 0 ||
      props.content.byteLength >
        (props.contentType === RECORD_BINARY_CONTENT_TYPE
          ? RECORD_BINARY_MAX_SIZE
          : ATTACHMENT_MAX_BYTE_SIZE) ||
      props.fileName.trim().length === 0 ||
      props.fileName.trim().length > ATTACHMENT_MAX_FILE_NAME_LENGTH ||
      props.ownerAccountId.trim().length === 0 ||
      props.contentType.trim().length === 0 ||
      !Number.isSafeInteger(props.now.getTime())
    ) {
      return new Error("invalid encrypted attachment storage command")
    }

    const notConfigured = attachmentScanPolicy.parseNotConfigured(
      props.storage.env.ATTACHMENT_SCAN_NOT_CONFIGURED,
    )

    if (notConfigured instanceof Error) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_scan_setting_invalid",
        "添付の検査の設定が不正です",
        { cause: notConfigured },
      )
    }

    const registry = AttachmentKekRegistry.fromEnv(props.storage.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const encrypted = await encryptAttachment(props.content, registry.current())

    const id = this.c.var.uuid()

    const objectKey = `att/${id}`

    const repository = new AttachmentAdapter(this.c)

    const reserved = await repository.reserve({
      id,
      ownerAccountId: props.ownerAccountId,
      objectKey,
      contentType: props.contentType,
      byteSize: props.content.byteLength,
      fileName: props.fileName.trim(),
      plaintextSha256: encrypted.plaintextSha256,
      wrappedDek: encrypted.wrappedDek,
      wrappedDekIv: encrypted.wrappedDekIv,
      contentIv: encrypted.contentIv,
      kekVersion: encrypted.kekVersion,
      createdAt: props.now,
    })

    if (reserved instanceof Error) {
      return reserved
    }

    const stored = await new AttachmentObjectAdapter(this.c).put(
      props.storage,
      objectKey,
      encrypted.ciphertext,
    )

    if (stored instanceof Error) {
      return stored
    }

    const pending = await repository.markPending(id)

    if (pending instanceof Error) {
      return pending
    }

    const scans = new AttachmentScanAdapter(this.c)
    const reservedScan = await scans.find(id)

    const scan =
      reservedScan instanceof Error || reservedScan === null
        ? null
        : await scans.record({
            scan: props.storage,
            pending: reservedScan,
            content: {
              attachmentId: id,
              contentType: props.contentType,
              byteSize: props.content.byteLength,
              plaintextSha256: encrypted.plaintextSha256,
              content: props.content,
            },
            notConfigured,
            at: props.now,
          })

    return {
      id,
      fileName: props.fileName.trim(),
      contentType: props.contentType,
      byteSize: props.content.byteLength,
      plaintextSha256: encrypted.plaintextSha256,
      createdAt: props.now,
      scan: scan === null || scan instanceof Error ? "pending" : scan.state,
    }
  }
}
