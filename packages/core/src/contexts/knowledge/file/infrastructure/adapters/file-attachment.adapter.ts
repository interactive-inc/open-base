import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

type Attachment = Readonly<{
  attachment_id: string
  sha256: string
  file_name: string
  content_type: string
  byte_size: number
}>

/** ファイルの新しい本体を、記録する本人が預けて、まだどの記録にも紐付いていない添付として確かめ、紐付ける。 */
export class FileAttachmentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepareLink(attachment: Attachment) {
    const prepared = await new SystemAttachmentEvidence(this.c).prepare({
      attachmentIds: [attachment.attachment_id],
      ownerAccountId: this.c.var.revisions.access.accountId,
      linkedAttachmentIds: new Set(),
      expected: [
        {
          id: attachment.attachment_id,
          sha256: attachment.sha256,
          fileName: attachment.file_name,
          contentType: attachment.content_type,
          byteSize: attachment.byte_size,
        },
      ],
      at: this.c.var.revisions.access.now,
    })

    if (prepared instanceof Error) {
      return prepared.kind === "unexpected" || prepared.kind === "unavailable"
        ? new UnavailableError("file_attachment_unavailable", undefined, { cause: prepared })
        : new ConflictError("file_attachment_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
