import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentKekFingerprintAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-kek-fingerprint.adapter"

export const OpenAttachmentKekFingerprint: new (c: Context) => {
  readonly forStorage: AttachmentKekFingerprintAdapter["forStorage"]
} = AttachmentKekFingerprintAdapter
