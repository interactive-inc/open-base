import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-object.adapter"
import type { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment.adapter"
import { UNLINKED_ATTACHMENT_RETENTION_MILLISECONDS } from "@open-base/core/system/attachment/lib/unlinked-attachment-retention"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"

/** 一回で回収する上限。残りは次の実行が拾う。 */
const PURGE_LIMIT = 100

type Deps = Readonly<{
  attachments: AttachmentAdapter
  objects: AttachmentObjectAdapter
}>

type Props = Readonly<{
  storage: SystemAttachmentStorageContext["env"]
  now: Date
}>

/**
 * 紐付かないまま保持期限を過ぎた添付を消し、消した添付の識別子を返す。
 * 鍵の破棄と紐付けの禁止を本体の削除より先に確定し、失敗した行は消去済みのまま次の実行で再試行する。
 */
export class PurgeUnlinkedAttachments {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}

  async execute(props: Props): Promise<ReadonlyArray<string> | Error> {
    const threshold = new Date(props.now.getTime() - UNLINKED_ATTACHMENT_RETENTION_MILLISECONDS)
    const store = this.deps.objects.forStorage({ env: props.storage })
    const stale = await this.deps.attachments.listStaleUnlinked(threshold, PURGE_LIMIT, props.now)

    if (stale instanceof Error) {
      return stale
    }

    const purged: string[] = []

    for (const row of stale) {
      const claimed = await this.deps.attachments.claimUnlinkedPurge(row.id, threshold, props.now)

      if (claimed instanceof Error) {
        return claimed
      }

      if (claimed === null) {
        continue
      }

      const deleted = await store.delete(claimed.objectKey)

      if (deleted instanceof Error) {
        return deleted
      }

      const removed = await this.deps.attachments.deleteUnlinked(claimed.id)

      if (removed instanceof Error) {
        return removed
      }

      if (removed) {
        purged.push(claimed.id)
      }
    }

    return purged
  }
}
