import type { Context } from "@open-base/core/lib/database/execution-context"
import { IdentityAttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/identity-attachment.adapter"

export const BuildIdentityAttachment: new (c: Context) => IdentityAttachmentAdapter =
  IdentityAttachmentAdapter
