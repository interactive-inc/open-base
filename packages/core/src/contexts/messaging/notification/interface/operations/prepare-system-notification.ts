import type { Context } from "@open-base/core/lib/database/execution-context"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { ValidationError } from "@open-base/core/lib/errors"
import { NotificationMessageEntity } from "@open-base/core/messaging/notification/domain/entities/notification-message.entity"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"

type Reference = Readonly<{ type: string; id: string }>

type Notice = Readonly<{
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

type Props = Notice | Readonly<{ notifications: readonly Notice[] }>

/**
 * 同じ通知を複数人に届けるときは recipientAccountIds にまとめる。宛先ごとに内容や公開の鍵が異なるときは
 * notifications に各通知を並べる。業務の書き込みと同じバッチに並べられるよう、Drizzle の文を返す。D1 のバッチに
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
    const messages: NotificationMessageEntity[] = []

    for (const notice of "notifications" in props ? props.notifications : [props]) {
      const message = NotificationMessageEntity.create(notice, this.c.var.uuid)

      if (message instanceof Error) {
        return message
      }

      messages.push(message)
    }

    return new NotificationMessageRepository(this.c).prepareSave(messages)
  }
}
