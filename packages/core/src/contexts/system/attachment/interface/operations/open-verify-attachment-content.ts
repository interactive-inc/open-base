import type { Context } from "@open-base/core/lib/database/execution-context"
import { VerifyAttachmentContentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/verify-attachment-content.adapter"

export type VerifyAttachmentContentPort = Readonly<{
  readonly execute: ReturnType<VerifyAttachmentContentAdapter["forStorage"]>["execute"]
}>

export const OpenVerifyAttachmentContent: new (c: Context) => {
  readonly forStorage: VerifyAttachmentContentAdapter["forStorage"]
} = VerifyAttachmentContentAdapter
