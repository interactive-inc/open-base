import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentEntity } from "@open-base/core/system/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import type { AttachmentContentScanner } from "@open-base/core/system/attachment/domain/services/attachment-content-scanner.service"
import type { AttachmentContentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-content.adapter"
import type { AttachmentInspectionAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-inspection.adapter"
import type { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"

type Deps = Readonly<{
  attachments: AttachmentRepository
  contents: AttachmentContentAdapter
  inspection: AttachmentInspectionAdapter
}>

type Props = Readonly<{
  scanner: AttachmentContentScanner
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  attachmentId: string
  now: Date
}>

/**
 * 預かった添付の内容を配備の検査器で検査し直す。failed と unscanned は、先に pending へ戻してから検査するので、本体を
 * 読めなければ取り出しと紐付けを拒否し続ける。clean と infected は変えずに返すので、再送しても結果は変わらない。
 * 検査器を構成した配備が、構成する前に預かった unscanned の添付や、検査に失敗した添付に使う。
 */
export class ScanAttachment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AttachmentEntity | Error> {
    const attachment = await this.deps.attachments.findById(props.attachmentId)

    if (attachment instanceof Error) {
      return attachment
    }

    if (
      attachment === null ||
      attachment.status === "erased" ||
      attachment.status === "uploading"
    ) {
      return new SystemAttachmentError("not_found", "attachment_not_found", "添付が見つかりません")
    }

    if (attachment.scanState === "clean" || attachment.scanState === "infected") {
      return attachment
    }

    const pending =
      attachment.scanState === "pending" ? attachment : await this.restart(attachment, props.now)

    if (pending instanceof Error) {
      return pending
    }

    const content = await this.deps.contents.execute({
      attachment: pending,
      storage: props.storage,
    })

    if (content instanceof Error) {
      return content
    }

    const inspected = await this.deps.inspection.execute({
      scanner: props.scanner,
      attachment: pending,
      content,
      at: props.now,
    })

    return inspected instanceof Error
      ? inspected
      : await this.deps.attachments.save(pending, inspected)
  }

  private async restart(attachment: AttachmentEntity, at: Date): Promise<AttachmentEntity | Error> {
    const pending = attachment.moveScan("pending", null, at)

    return pending instanceof Error
      ? pending
      : await this.deps.attachments.save(attachment, pending)
  }
}
