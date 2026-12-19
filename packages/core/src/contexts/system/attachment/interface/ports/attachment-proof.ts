import type { AttachmentStatus } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-status.definition"

/** 本文の検証時に確認した状態。同一の内容と鍵が維持されていることを更新時に照合する。 */
export type AttachmentProof = Readonly<{
  id: string
  ownerAccountId: string
  objectKey: string
  contentType: string
  byteSize: number
  fileName: string
  plaintextSha256: string
  wrappedDek: string | null
  wrappedDekIv: string | null
  contentIv: string
  kekVersion: number
  createdAt: Date
  linkedAt: Date | null
  status: AttachmentStatus
  erasedAt: Date | null
}>
