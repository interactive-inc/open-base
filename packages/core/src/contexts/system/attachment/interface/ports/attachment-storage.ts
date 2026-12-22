import type { AttachmentScanState } from "@open-base/core/system/attachment/lib/attachments/attachment-scan"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachments/attachment-bytes.value"

export type AttachmentStorageCommand = Readonly<{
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
