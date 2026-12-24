import type { Context } from "@open-base/core/lib/database/execution-context"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { ValidationError } from "@open-base/core/lib/errors"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { NotificationMessageRepository } from "@open-base/core/system/notification/infrastructure/repositories/notification-message.repository"

type Reference = Readonly<{ type: string; id: string }>

type Props = Readonly<{
  recipientAccountIds: readonly string[]
  kind: string
  title: string
  body?: string | null
  source?: Reference | null
  action?: Reference | null
  resourceScope?: Reference | null
  priority?: "low" | "normal" | "high" | "critical"
  sender?: Readonly<{ accountId: string | null; label: string | null }> | null
  publicationKey: string
  createdAt: Date
}>

/**
 * 業務の書き込みと同じバッチに並べる、通知を一通保存する文を作る。文は Drizzle の組み立てのまま返すので、D1 のバッチに
 * 並べるときは `toD1Statement` で変える。
 *
 * バッチをやり直しても一度だけ届くよう、`publicationKey` を必ず決める。今は有効でない宛先が一人でもいるとバッチが止まる。
 * 呼ぶ側は `isAbortedByGuard(error, "recipient_not_found")` で見分け、自分の業務の失敗に変える。
 */
export class PrepareSystemNotification {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props): ReadonlyArray<BatchStatement> | ValidationError {
    const message = NotificationMessageEntity.create(props, this.c.var.uuid)

    return message instanceof Error
      ? message
      : new NotificationMessageRepository(this.c).prepareSave(message)
  }
}
