import { createContext } from "@open-base/core/lib/database/create-context"
import { AttachmentObjectAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { PurgeUnlinkedAttachments } from "@open-base/core/attachment/attachment/application/purge-unlinked-attachments"
import type { Bindings } from "@/bindings"

/**
 * 紐付かないまま保持期限を過ぎた添付を、定期起動から掃除する。
 * `ATTACHMENT_PURGE_SCHEDULE_ENABLED="true"` と添付の保存先がある配備だけで動く。
 * `POST /system/attachments/purge-unlinked` と同じ操作を使う。消せない添付があっても残りを消してから失敗を返し、
 * 消せなかった添付は次回以後の起動で再試行する。
 */
export async function runScheduledAttachmentPurge(
  input: Readonly<{
    env: Pick<Bindings, "DB" | "ATTACHMENTS" | "ATTACHMENT_PURGE_SCHEDULE_ENABLED">
    clock: () => Date
  }>,
) {
  const enabled = input.env.ATTACHMENT_PURGE_SCHEDULE_ENABLED
  if (enabled === undefined || enabled === "" || enabled === "false") {
    return []
  }
  if (enabled !== "true") {
    return new Error("attachment purge schedule configuration is invalid")
  }
  if (input.env.ATTACHMENTS === undefined) {
    return new Error("attachment purge schedule requires attachment storage")
  }

  const c = createContext(input)
  return await new PurgeUnlinkedAttachments(c, {
    attachments: new AttachmentRepository(c),
    objects: new AttachmentObjectAdapter(c),
  }).execute({ storage: { ATTACHMENTS: input.env.ATTACHMENTS }, now: input.clock() })
}
