import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import { AttachmentContentValue } from "@open-base/core/system/attachment/domain/values/attachment-content.value"
import type { AttachmentScanStateValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-state.value"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-scan.adapter"
import { AttachmentScanSettingValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-setting.value"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentContentScanner } from "@open-base/core/system/attachment/domain/services/attachment-content-scanner.service"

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

type StoredAttachment = Readonly<{
  id: string
  fileName: string
  contentType: string
  byteSize: number
  plaintextSha256: string
  createdAt: Date
  /** 預けた時点の内容の検査の状態。clean か unscanned になるまで取り出しと紐付けを拒否する。 */
  scan: AttachmentScanStateValue["value"]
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
      !AttachmentContentValue.isStorable({
        byteSize: props.content.byteLength,
        fileName: props.fileName,
      }) ||
      props.ownerAccountId.trim().length === 0 ||
      props.contentType.trim().length === 0 ||
      !Number.isSafeInteger(props.now.getTime())
    ) {
      return new Error("invalid encrypted attachment storage command")
    }

    const setting = AttachmentScanSettingValue.create(
      props.storage.env.ATTACHMENT_SCAN_NOT_CONFIGURED,
    )

    if (setting instanceof Error) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_scan_setting_invalid",
        "添付の検査の設定が不正です",
        { cause: setting },
      )
    }

    const registry = AttachmentKekRegistryValue.fromEnv(props.storage.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return registry
    }

    const encrypted = await registry.current().encrypt(props.content)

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
            scanner: props.storage.var?.attachmentScanner,
            pending: reservedScan,
            content: {
              attachmentId: id,
              contentType: props.contentType,
              byteSize: props.content.byteLength,
              plaintextSha256: encrypted.plaintextSha256,
              content: props.content,
            },
            notConfigured: setting.notConfigured,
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
