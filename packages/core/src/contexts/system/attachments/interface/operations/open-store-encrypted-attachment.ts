import { StoreEncryptedAttachmentAdapter } from "@/contexts/system/attachments/infrastructure/adapters/attachments/store-encrypted-attachment.adapter"

export type StoreEncryptedAttachmentPort = Pick<StoreEncryptedAttachmentAdapter, "run">

export function openStoreEncryptedAttachment(
  ...args: ConstructorParameters<typeof StoreEncryptedAttachmentAdapter>
): StoreEncryptedAttachmentPort {
  const target = new StoreEncryptedAttachmentAdapter(...args)
  return Object.freeze({
    run: target.run.bind(target),
  })
}
