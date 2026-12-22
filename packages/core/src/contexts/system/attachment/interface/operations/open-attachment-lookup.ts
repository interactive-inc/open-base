import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"

export type AttachmentLookupPort = Readonly<{
  readonly findById: AttachmentAdapter["findById"]
}>

export const OpenAttachmentLookup: new (c: Context) => AttachmentLookupPort = AttachmentAdapter
