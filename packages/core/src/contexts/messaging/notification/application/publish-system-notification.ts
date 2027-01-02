import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotificationMessageEntity } from "@open-base/core/messaging/notification/domain/entities/notification-message.entity"
import type { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"

type Reference = Readonly<{ type: string; id: string }>

type Deps = Readonly<{
  messageRepository: NotificationMessageRepository
}>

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
  publicationKey?: string | null
  createdAt: Date
}>

/**
 * 一人以上の有効なアカウントに通知を一通届ける。同じ公開の鍵の通知が既にあれば、最初の通知の識別子と時刻を返す。
 * 今は有効でない宛先が一人でもいれば、誰にも届けず `recipient_not_found` を返す。
 */
export class PublishSystemNotification {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const message = NotificationMessageEntity.create(props, this.c.var.uuid)

    return message instanceof Error ? message : this.deps.messageRepository.save(message)
  }
}
