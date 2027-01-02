import type { Context } from "@open-base/core/lib/database/execution-context"
import { StoreAttachment } from "@open-base/core/attachment/attachment/application/store-attachment"
import { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"
import { AttachmentInspectionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-inspection.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { openSystemAccess } from "@tests/system/open-system-access.test-support"

type Props = Omit<Parameters<StoreAttachment["execute"]>[0], "content" | "byteSize"> &
  Readonly<{
    content: Uint8Array<ArrayBuffer>
    /** 送る側が申告する大きさ。渡さなければ、内容の大きさのとおりに申告する。 */
    byteSize?: number
  }>

/** 添付を一つ預ける。`guards` を渡さなければ、本人の確かめを通したものとして扱う。 */
export function storeTestAttachment(
  c: Context,
  props: Props,
  guards: ReadonlyArray<D1PreparedStatement> = [],
) {
  const access = openSystemAccess(c, props.ownerAccountId, props.now, guards)

  return new StoreAttachment(access, {
    attachments: new AttachmentRepository(access),
    contents: new AttachmentContentAdapter(access),
    inspection: new AttachmentInspectionAdapter(access),
  }).execute({
    ...props,
    byteSize: props.byteSize ?? props.content.byteLength,
    content: new Blob([props.content]).stream(),
  })
}
