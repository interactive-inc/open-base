import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"

/** 添付メタデータの保存口を開く。本体の所在と復号鍵はここだけが持つ。 */
export function openSystemAttachments(c: Context): AttachmentAdapter {
  return new AttachmentAdapter(c)
}
