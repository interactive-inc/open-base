import type { Context } from "@open-base/core/lib/database/execution-context"
import { StoreEncryptedAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/store-encrypted-attachment.adapter"

export type StoreEncryptedAttachmentPort = Readonly<{
  readonly run: ReturnType<StoreEncryptedAttachmentAdapter["forStorage"]>["run"]
}>

export const OpenStoreEncryptedAttachment: new (c: Context) => {
  readonly forStorage: StoreEncryptedAttachmentAdapter["forStorage"]
} = StoreEncryptedAttachmentAdapter
