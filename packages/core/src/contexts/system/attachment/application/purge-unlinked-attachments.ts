import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import type { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import { AttachmentPurgeError } from "@open-base/core/system/attachment/application/errors"

/** 業務レコードへ紐づかない添付を保持する期間。 */
const RETENTION_MILLISECONDS = 24 * 60 * 60 * 1000

/** 一回で回収する上限。残りは次の実行が拾う。 */
const PURGE_LIMIT = 100

type Deps = Readonly<{
  attachments: AttachmentAdapter
  objects: AttachmentObjectAdapter
}>

type Props = Readonly<{
  /** 配備の添付の保存先。 */
  storage: Readonly<{ ATTACHMENTS?: R2Bucket }>
  now: Date
}>

/**
 * 紐付かないまま保持期限を過ぎた添付を消し、消した添付の識別子を返す。
 * 鍵の破棄と紐付けの禁止を本体の削除より先に確定し、失敗した行は消去済みのまま次の実行で再試行する。
 * 消せない添付があっても残りを最後まで進め、一件でも残れば、消した添付と残った添付を失敗で返す。
 */
export class PurgeUnlinkedAttachments {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}

  async execute(props: Props): Promise<ReadonlyArray<string> | Error> {
    const threshold = new Date(props.now.getTime() - RETENTION_MILLISECONDS)
    const store = this.deps.objects.forStorage({ env: props.storage })
    const stale = await this.deps.attachments.listStaleUnlinked(threshold, PURGE_LIMIT, props.now)

    if (stale instanceof Error) {
      return stale
    }

    const purged: string[] = []
    const failures: Array<Readonly<{ id: string; cause: Error }>> = []

    for (const row of stale) {
      const removed = await this.purge(row.id, store, threshold, props.now)

      if (removed instanceof Error) {
        failures.push({ id: row.id, cause: removed })
      } else if (removed) {
        purged.push(row.id)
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

  /** 一件を消し、この実行が消したかを返す。走査の後に紐付いた添付と、別の実行が先に消した添付は false になる。 */
  private async purge(
    id: string,
    store: ReturnType<AttachmentObjectAdapter["forStorage"]>,
    threshold: Date,
    now: Date,
  ): Promise<boolean | Error> {
    const claimed = await this.deps.attachments.claimUnlinkedPurge(id, threshold, now)

    if (claimed instanceof Error) {
      return claimed
    }

    if (claimed === null) {
      return false
    }

    const deleted = await store.delete(claimed.objectKey)

    if (deleted instanceof Error) {
      return deleted
    }

    return await this.deps.attachments.deleteUnlinked(claimed.id)
  }
}
