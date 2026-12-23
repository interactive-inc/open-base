import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"

type Props = Readonly<{
  attachmentId: string
}>

/** 添付の記録を一つ読む。 */
export class ReadAttachment {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new AttachmentAdapter(this.c).findById(props.attachmentId)
  }
}
