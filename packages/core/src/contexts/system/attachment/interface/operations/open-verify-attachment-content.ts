import type { Context } from "@open-base/core/lib/database/execution-context"
import { VerifyAttachmentContentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/verify-attachment-content.adapter"

export const OpenVerifyAttachmentContent: new (c: Context) => {
  readonly forStorage: VerifyAttachmentContentAdapter["forStorage"]
} = VerifyAttachmentContentAdapter
