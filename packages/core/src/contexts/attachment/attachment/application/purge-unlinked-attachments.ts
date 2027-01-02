import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { AttachmentPurgeError } from "@open-base/core/attachment/attachment/application/errors"
import type { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import type { AttachmentObjectAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-object.adapter"
import type { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"

/** 業務レコードへ紐づかない添付を保持する期間。 */
const RETENTION_MILLISECONDS = 24 * 60 * 60 * 1000

/** 一回で回収する上限。残りは次の実行が拾う。 */
const PURGE_LIMIT = 100

type Deps = Readonly<{
  attachments: AttachmentRepository
  objects: AttachmentObjectAdapter
}>

type Props = Readonly<{
  /** 配備の添付の保存先。 */
  storage: Readonly<{ ATTACHMENTS?: R2Bucket }>
  actor?: "administrator"
  now: Date
}>

/**
 * 紐付かないまま保持期限を過ぎた添付を消し、消した添付の識別子を返す。
 * 鍵の破棄と紐付けの禁止を本体の削除より先に確定し、失敗した行は消去済みのまま後の実行で再試行する。
 * 消せない添付があっても残りを最後まで進め、一件でも残れば、消した添付と残った添付を失敗で返す。
 */
export class PurgeUnlinkedAttachments {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}

  async execute(props: Props): Promise<ReadonlyArray<string> | Error> {
    const stale = await this.deps.attachments.findStaleUnlinked(
      new Date(props.now.getTime() - RETENTION_MILLISECONDS),
      PURGE_LIMIT,
      props.now,
    )

    if (stale instanceof Error) {
      return stale
    }

    const purged: string[] = []
    const failures: Array<Readonly<{ id: string; cause: Error }>> = []

    for (const attachment of stale) {
      const removed = await this.purge(attachment, props)

      if (removed instanceof ForbiddenError) {
        return removed
      }

      if (removed instanceof Error) {
        failures.push({ id: attachment.id, cause: removed })
        await this.deps.attachments.postponePurge(attachment.id, props.now)
      } else if (removed) {
        purged.push(attachment.id)
      }
    }

    if (failures.length > 0) {
      return new AttachmentPurgeError(
        purged,
        failures.map((failure) => failure.id),
        { cause: failures[0]?.cause },
      )
    }

    return purged
  }

  /**
   * 一件を消し、この実行が消したかを返す。走査の後に紐付いた添付、保全された添付、別の実行が先に消し始めた添付には
   * 触らず false にする。
   */
  private async purge(attachment: AttachmentEntity, props: Props): Promise<boolean | Error> {
    // 鍵の破棄が確定した後の本体の削除は、前回失敗した後の再試行を含めて続ける。
    const erased =
      attachment.status === "erased"
        ? attachment
        : await this.deps.attachments.save(attachment, attachment.erase(props.now), props.actor)

    if (erased instanceof SystemAttachmentError && erased.code === "attachment_access_changed") {
      return new ForbiddenError("attachment_access_changed", undefined, { cause: erased })
    }

    if (erased instanceof ConflictError) {
      return false
    }

    if (erased instanceof Error) {
      return erased
    }

    const deleted = await this.deps.objects.delete({ env: props.storage }, erased.objectKey)

    if (deleted instanceof Error) {
      return deleted
    }

    return this.deps.attachments.delete(erased.id)
  }
}
