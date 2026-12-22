import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentKekRegistry } from "@open-base/core/system/attachment/lib/encryption/attachment-kek-registry"
import { decryptAttachment } from "@open-base/core/system/attachment/lib/encryption/decrypt-attachment"
import { toSha256Hex } from "@open-base/core/system/attachment/lib/encryption/to-sha256-hex"
import type { AttachmentScan } from "@open-base/core/system/attachment/lib/attachments/attachment-scan"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { SystemAttachmentScanContext } from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"
import type { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-object.adapter"
import type { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-scan.adapter"

type Deps = Readonly<{
  attachments: AttachmentAdapter
  scans: AttachmentScanAdapter
  objects: AttachmentObjectAdapter
}>

type Props = Readonly<{
  /** 配備の保存先、鍵、検査器。 */
  storage: SystemAttachmentStorageContext & SystemAttachmentScanContext
  attachmentId: string
  now: Date
}>

/**
 * 預かった添付の内容を配備の検査器で検査し直す。pending はそのまま、failed と unscanned は pending へ戻してから
 * 検査する。clean と infected は変えずに今の状態を返すので、同じ要求を再送しても結果は変わらない。
 * 検査器を構成した配備が、構成する前に預かった unscanned の添付や、検査に失敗した添付に使う。
 */
export class ScanAttachment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentScan | SystemAttachmentError> {
    if (props.storage.var?.attachmentScanner === undefined) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_scanner_unconfigured",
        "添付の検査器が構成されていません",
      )
    }

    if (!Number.isSafeInteger(props.now.getTime())) {
      return new SystemAttachmentError("validation", "attachment_scan_invalid", "時刻が不正です")
    }

    const row = await this.deps.attachments.findById(props.attachmentId)

    if (row instanceof SystemAttachmentError) {
      return row
    }

    if (row instanceof Error) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_read_failed",
        "添付の取得に失敗しました",
        { cause: row },
      )
    }

    if (
      row === null ||
      row.status === "erased" ||
      row.status === "uploading" ||
      row.wrappedDek === null ||
      row.wrappedDekIv === null
    ) {
      return new SystemAttachmentError("not_found", "attachment_not_found", "添付が見つかりません")
    }

    const scans = this.deps.scans
    const current = await scans.find(row.id)

    if (current instanceof Error) {
      return current
    }

    if (current === null) {
      return new SystemAttachmentError("not_found", "attachment_not_found", "添付が見つかりません")
    }

    if (current.state === "clean" || current.state === "infected") {
      return current
    }

    const pending =
      current.state === "pending"
        ? current
        : await scans.transition(current, "pending", null, props.now)

    if (pending instanceof Error) {
      return pending
    }

    const registry = AttachmentKekRegistry.fromEnv(props.storage.env.ATTACHMENT_KEKS)

    if (registry instanceof Error) {
      return ScanAttachment.unavailable(registry)
    }

    const kek = registry.resolve(row.kekVersion)

    if (kek instanceof Error) {
      return ScanAttachment.unavailable(kek)
    }

    const ciphertext = await this.deps.objects.get(props.storage, row.objectKey)

    if (ciphertext instanceof Error) {
      return ScanAttachment.unavailable(ciphertext)
    }

    const content = await decryptAttachment(
      ciphertext,
      {
        wrappedDek: row.wrappedDek,
        wrappedDekIv: row.wrappedDekIv,
        contentIv: row.contentIv,
        kekVersion: row.kekVersion,
      },
      kek,
    )

    if (content instanceof Error) {
      return ScanAttachment.unavailable(content)
    }

    if (
      content.byteLength !== row.byteSize ||
      (await toSha256Hex(content)) !== row.plaintextSha256
    ) {
      return new SystemAttachmentError(
        "unprocessable",
        "attachment_integrity_mismatch",
        "添付の内容がメタデータと一致しません",
      )
    }

    return scans.record({
      scan: props.storage,
      pending,
      content: {
        attachmentId: row.id,
        contentType: row.contentType,
        byteSize: row.byteSize,
        plaintextSha256: row.plaintextSha256,
        content,
      },
      notConfigured: false,
      at: props.now,
    })
  }

  /** 本体を読めなければ検査は pending のまま残し、取り出しと紐付けを拒否し続ける。 */
  private static unavailable(cause: Error): SystemAttachmentError {
    if (cause instanceof SystemAttachmentError) {
      return cause
    }

    return new SystemAttachmentError(
      "unavailable",
      "attachment_scan_content_unavailable",
      "検査する添付の内容を読めません",
      { cause },
    )
  }
}
