import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import type { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import type { AttachmentBytes } from "@open-base/core/attachment/attachment/domain/values/attachment-bytes.value"
import { AttachmentRangeValue } from "@open-base/core/attachment/attachment/domain/values/attachment-range.value"
import { AttachmentScanStateValue } from "@open-base/core/attachment/attachment/domain/values/attachment-scan-state.value"
import { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"

type Props = Readonly<{
  /** 操作する人に見せてよいと、呼ぶ側が確かめた添付。 */
  attachment: AttachmentEntity
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
  /** 何を開いたとして監査に残すか。内容のハッシュ、大きさ、範囲はここで足す。 */
  audit: Parameters<RevisionAccess["audit"]>[0]
  /** 操作する人の権限のほかに、見せる時にも確かめる条件の文。 */
  guards: ReadonlyArray<D1PreparedStatement>
}>

/**
 * 添付を開く。閲覧の監査と、操作する人が今も有効で添付が変わっていないことの確かめを、本体の始まりを開いた後の一つの
 * バッチで済ませてから、残りを流す。
 */
export class AttachmentDisclosureAdapter {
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
    if (!new AttachmentScanStateValue({ value: props.attachment.scanState }).isAccepted) {
      return this.unavailable()
    }

    const range = AttachmentRangeValue.create({
      requested: props.range,
      byteSize: props.attachment.byteSize,
    })

    if (range instanceof Error) {
      return range
    }

    const content = await new AttachmentContentAdapter(this.c).read({
      attachment: props.attachment,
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
          ...props.audit,
          metadata: {
            ...props.audit.metadata,
            sha256: props.attachment.plaintextSha256,
            byteSize: props.attachment.byteSize,
            ...(range.isPartial ? { range: range.contentRange } : {}),
          },
        }),
        ...this.c.var.revisions.access.guards,
        ...props.guards,
        toD1Statement(
          this.c.env.DB,
          abortUnless({
            database: this.c.var.database,
            condition: new AttachmentRepository(this.c).currentCondition([props.attachment]),
            reason: "attachment_changed",
          }),
        ),
      ])
    } catch (cause) {
      content.cancel().catch(() => undefined)

      return isAbortedByGuard(cause, "attachment_changed")
        ? new SystemAttachmentError("not_found", "attachment_not_found", "attachment not found", {
            cause,
          })
        : this.unavailable(cause)
    }

    return { attachment: props.attachment, range, content }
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
