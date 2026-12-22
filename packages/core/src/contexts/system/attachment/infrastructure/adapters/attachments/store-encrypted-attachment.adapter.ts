import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  RECORD_BINARY_CONTENT_TYPE,
  RECORD_BINARY_MAX_SIZE,
} from "@open-base/core/system/attachment/lib/attachments/record-payload-format"
import { encryptAttachment } from "@open-base/core/system/attachment/lib/encryption/encrypt-attachment"
import { AttachmentKekRegistry } from "@open-base/core/system/attachment/lib/encryption/attachment-kek-registry"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-object.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"
import {
  ATTACHMENT_MAX_BYTE_SIZE,
  ATTACHMENT_MAX_FILE_NAME_LENGTH,
} from "@open-base/core/system/attachment/lib/attachments/attachment-content-constants"
import type { AttachmentScanState } from "@open-base/core/system/attachment/lib/attachments/attachment-scan"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachments/attachment-bytes.value"
import { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-scan.adapter"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/services/attachment-scan.service"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"

const attachmentScanPolicy = new AttachmentScanPolicy()

type AttachmentStorageCommand = Readonly<{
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

type OperationOptions = SystemAttachmentStorageContext & SystemAttachmentScanContext

/**
 * 内容種別を所有側で検査したデータを、予約行・暗号文・未紐付け状態の順で保存し、最後に内容を検査する。
 * 検査の記録に失敗しても添付は pending の検査のまま残り、取り出しと紐付けを拒否する。
 */
export class StoreEncryptedAttachmentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async run(
    options: OperationOptions,
    command: AttachmentStorageCommand,
  ): Promise<StoredAttachment | Error> {
    if (
      command.content.byteLength <= 0 ||
      command.content.byteLength >
        (command.contentType === RECORD_BINARY_CONTENT_TYPE
          ? RECORD_BINARY_MAX_SIZE
          : ATTACHMENT_MAX_BYTE_SIZE) ||
      command.fileName.trim().length === 0 ||
      command.fileName.trim().length > ATTACHMENT_MAX_FILE_NAME_LENGTH ||
      command.ownerAccountId.trim().length === 0 ||
      command.contentType.trim().length === 0 ||
      !Number.isSafeInteger(command.now.getTime())
    ) {
      return new Error("invalid encrypted attachment storage command")
    }

    const notConfigured = attachmentScanPolicy.parseNotConfigured(
      options.env.ATTACHMENT_SCAN_NOT_CONFIGURED,
    )

    if (notConfigured instanceof Error) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_scan_setting_invalid",
        "添付の検査の設定が不正です",
        { cause: notConfigured },
      )
    }

    const registry = AttachmentKekRegistry.fromEnv(options.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const encrypted = await encryptAttachment(command.content, registry.current())

    const id = this.c.var.uuid()

    const objectKey = `att/${id}`

    const repository = new AttachmentAdapter(this.c)

    const reserved = await repository.reserve({
      id,
      ownerAccountId: command.ownerAccountId,
      objectKey,
      contentType: command.contentType,
      byteSize: command.content.byteLength,
      fileName: command.fileName.trim(),
      plaintextSha256: encrypted.plaintextSha256,
      wrappedDek: encrypted.wrappedDek,
      wrappedDekIv: encrypted.wrappedDekIv,
      contentIv: encrypted.contentIv,
      kekVersion: encrypted.kekVersion,
      createdAt: command.now,
    })

    if (reserved instanceof Error) {
      return reserved
    }

    const stored = await new AttachmentObjectAdapter(this.c).put(
      options,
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
            scan: options,
            pending: reservedScan,
            content: {
              attachmentId: id,
              contentType: command.contentType,
              byteSize: command.content.byteLength,
              plaintextSha256: encrypted.plaintextSha256,
              content: command.content,
            },
            notConfigured,
            at: command.now,
          })

    return {
      id,
      fileName: command.fileName.trim(),
      contentType: command.contentType,
      byteSize: command.content.byteLength,
      plaintextSha256: encrypted.plaintextSha256,
      createdAt: command.now,
      scan: scan === null || scan instanceof Error ? "pending" : scan.state,
    }
  }
}
