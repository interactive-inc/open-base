import type { Context } from "@open-base/core/lib/database/execution-context"
import { StoreAttachment } from "@open-base/core/system/attachment/application/store-attachment"
import { AttachmentInspectionAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-inspection.adapter"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import { openSystemAccess } from "@tests/system/open-system-access.test-support"

type Props = Parameters<StoreAttachment["execute"]>[0]

/** 添付を一つ預ける。`guards` を渡さなければ、本人の確かめを通したものとして扱う。 */
export function storeTestAttachment(
  c: Context,
  props: Props,
  guards: ReadonlyArray<D1PreparedStatement> = [],
) {
  const access = openSystemAccess(c, props.ownerAccountId, props.now, guards)

  return new StoreAttachment(access, {
    attachments: new AttachmentRepository(access),
    objects: new AttachmentObjectAdapter(access),
    inspection: new AttachmentInspectionAdapter(access),
  }).execute(props)
}
