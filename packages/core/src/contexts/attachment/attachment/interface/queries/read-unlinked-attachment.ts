import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { AttachmentDisclosureAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-disclosure.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { SystemAuditActionValue } from "@open-base/core/audit/audit/domain/values/system-audit-action.value"

type Props = Readonly<{
  attachmentId: string
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/** 紐付け前の添付を、預けた本人にだけ開く。紐付いた後は、添付を指す記録を持つ業務が `ReadLinkedAttachment` で開く。 */
export class ReadUnlinkedAttachment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const attachment = await new AttachmentRepository(this.c).findById(props.attachmentId)

    if (attachment instanceof Error) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_unavailable",
        "attachment service unavailable",
        { cause: attachment },
      )
    }

    if (
      attachment === null ||
      attachment.ownerAccountId !== this.c.var.revisions.access.accountId
    ) {
      return new SystemAttachmentError("not_found", "attachment_not_found", "attachment not found")
    }

    if (attachment.status !== "pending") {
      return new SystemAttachmentError(
        "not_found",
        "attachment_not_pending",
        "attachment is not waiting to be linked",
      )
    }

    return new AttachmentDisclosureAdapter(this.c).execute({
      attachment,
      storage: props.storage,
      range: props.range,
      audit: {
        targetType: "attachment",
        targetId: attachment.id,
        action: new SystemAuditActionValue({ name: "attachmentRead" }).value,
      },
      guards: [],
    })
  }
}
