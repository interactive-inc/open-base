import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { AttachmentDisclosureAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-disclosure.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"

type Props = Readonly<{
  /** 記録の版が指す添付。版が無いか、版がその添付を指さないか、操作する人に見せられなければ undefined。 */
  reference: Readonly<{ attachment_id: string; sha256: string }> | undefined
  /** 何を開いたとして監査に残すか。対象は、添付を指す記録の版にする。どの添付かはここで足す。 */
  audit: Parameters<RevisionAccess["audit"]>[0]
  /** 操作する人の権限のほかに、見せる時にも確かめる条件があれば、その文。 */
  guards?: ReadonlyArray<D1PreparedStatement>
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/**
 * 業務の記録に紐付いた添付を開く。System は業務の認可を知らないので、記録を読める人かと、版が指す添付かは、呼ぶ業務が
 * 確かめる。見せられない添付も、消した添付も、版が固定した内容と違う添付も、無い添付と同じ答えにする。
 */
export class ReadLinkedAttachment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const attachment =
      props.reference === undefined
        ? null
        : await new AttachmentRepository(this.c).findById(props.reference.attachment_id)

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
      attachment.status !== "linked" ||
      attachment.plaintextSha256 !== props.reference?.sha256
    ) {
      return new SystemAttachmentError("not_found", "attachment_not_found", "attachment not found")
    }

    return new AttachmentDisclosureAdapter(this.c).execute({
      attachment,
      storage: props.storage,
      range: props.range,
      audit: {
        ...props.audit,
        metadata: { ...props.audit.metadata, attachmentId: attachment.id },
      },
      guards: props.guards ?? [],
    })
  }
}
