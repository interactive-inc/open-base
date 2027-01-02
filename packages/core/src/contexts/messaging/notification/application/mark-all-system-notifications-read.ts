import type { Context } from "@open-base/core/lib/database/execution-context"
import type { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"

type Deps = Readonly<{
  deliveryRepository: NotificationDeliveryRepository
}>

type Props = Readonly<{
  recipientAccountId: string
  guard?: Parameters<NotificationDeliveryRepository["readAll"]>[0]["guard"]
  readAt: Date
  visibleScopes?: ReadonlyArray<Readonly<{ type: string; id: string }>>
}>

/** 本人に宛てた未読を全て既読にし、件数を返す。`visibleScopes` を渡すと、見せていない範囲の通知は未読のまま残す。 */
export class MarkAllSystemNotificationsRead {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return this.deps.deliveryRepository.readAll(props)
  }
}
