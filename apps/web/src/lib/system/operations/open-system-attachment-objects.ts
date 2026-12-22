import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-object.adapter"

/** 暗号化済みの添付本体を置く保存先を開く。 */
export function openSystemAttachmentObjects(
  c: Context,
  context: Parameters<AttachmentObjectAdapter["forStorage"]>[0],
): ReturnType<AttachmentObjectAdapter["forStorage"]> {
  return new AttachmentObjectAdapter(c).forStorage(context)
}
