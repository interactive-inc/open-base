import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotFoundError } from "@open-base/core/lib/errors"
import type { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"

type Deps = Readonly<{
  deliveryRepository: NotificationDeliveryRepository
}>

type Props = Readonly<{
  deliveryId: string
  recipientAccountId: string
  guard?: Parameters<NotificationDeliveryRepository["save"]>[1]
  dismissedAt: Date
}>

/** 本人に宛てた通知を一件、受信箱から消す。消した通知は本人にも見えず、戻せない。 */
export class DismissSystemNotification {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const delivery = await this.deps.deliveryRepository.find(
      props.deliveryId,
      props.recipientAccountId,
      props.guard,
    )

    if (delivery instanceof Error) {
      return delivery
    }

    if (delivery === null) {
      return new NotFoundError("notification_not_found")
    }

    const dismissed = delivery.dismiss(props.dismissedAt)

    return dismissed instanceof Error
      ? dismissed
      : this.deps.deliveryRepository.save(dismissed, props.guard)
  }
}
