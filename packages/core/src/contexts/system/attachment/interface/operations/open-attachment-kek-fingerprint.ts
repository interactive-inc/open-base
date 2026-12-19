import { AttachmentKekFingerprintAdapter } from "@/contexts/system/attachment/infrastructure/adapters/attachments/attachment-kek-fingerprint.adapter"

export type AttachmentKekFingerprintPort = Pick<AttachmentKekFingerprintAdapter, "prepare">

export function openAttachmentKekFingerprint(
  ...args: ConstructorParameters<typeof AttachmentKekFingerprintAdapter>
): AttachmentKekFingerprintPort {
  const target = new AttachmentKekFingerprintAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
