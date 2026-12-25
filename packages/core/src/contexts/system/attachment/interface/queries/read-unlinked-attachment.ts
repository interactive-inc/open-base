import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { AttachmentRangeValue } from "@open-base/core/system/attachment/domain/values/attachment-range.value"
import { AttachmentScanStateValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-state.value"
import { AttachmentContentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-content.adapter"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"

type Props = Readonly<{
  attachmentId: string
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/**
 * 紐付け前の添付を、預けた本人にだけ開く。閲覧の監査と、本人が今も有効で添付が変わっていないことの確かめを、本体の
 * 始まりを開いた後の一つのバッチで済ませてから、残りを流す。紐付いた後の閲覧は、親の記録を持つ業務が認可する。
 */
export class ReadUnlinkedAttachment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<
    | Readonly<{
        attachment: AttachmentEntity
        range: AttachmentRangeValue
        content: ReadableStream<AttachmentBytes>
      }>
    | SystemAttachmentError
  > {
    const repository = new AttachmentRepository(this.c)
    const attachment = await repository.findById(props.attachmentId)

    if (attachment instanceof Error) {
      return this.unavailable(attachment)
    }

    if (
      attachment === null ||
      attachment.ownerAccountId !== this.c.var.revisions.access.accountId
    ) {
      return this.notFound()
    }

    if (attachment.status !== "pending") {
      return new SystemAttachmentError(
        "not_found",
        "attachment_not_pending",
        "attachment is not waiting to be linked",
      )
    }

    if (!new AttachmentScanStateValue({ value: attachment.scanState }).isAccepted) {
      return this.unavailable()
    }

    const range = AttachmentRangeValue.create({
      requested: props.range,
      byteSize: attachment.byteSize,
    })

    if (range instanceof Error) {
      return range
    }

    const content = await new AttachmentContentAdapter(this.c).read({
      attachment,
      storage: props.storage,
      range,
    })

    if (content instanceof SystemAttachmentError) {
      return content
    }

    if (content instanceof Error) {
      return this.unavailable(content)
    }

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.audit({
          targetType: "attachment",
          targetId: attachment.id,
          action: new SystemAuditActionValue({ name: "attachmentRead" }).value,
          metadata: {
            sha256: attachment.plaintextSha256,
            byteSize: attachment.byteSize,
            ...(range.isPartial ? { range: range.contentRange } : {}),
          },
        }),
        ...this.c.var.revisions.access.guards,
        toD1Statement(
          this.c.env.DB,
          abortUnless({
            database: this.c.var.database,
            condition: repository.currentCondition([attachment]),
            reason: "attachment_changed",
          }),
        ),
      ])
    } catch (cause) {
      content.cancel().catch(() => undefined)

      return isAbortedByGuard(cause, "attachment_changed")
        ? this.notFound(cause)
        : this.unavailable(cause)
    }

    return { attachment, range, content }
  }

  private notFound(cause?: unknown): SystemAttachmentError {
    return new SystemAttachmentError("not_found", "attachment_not_found", "attachment not found", {
      cause,
    })
  }

  private unavailable(cause?: unknown): SystemAttachmentError {
    return new SystemAttachmentError(
      "unavailable",
      "attachment_unavailable",
      "attachment service unavailable",
      { cause },
    )
  }
}
