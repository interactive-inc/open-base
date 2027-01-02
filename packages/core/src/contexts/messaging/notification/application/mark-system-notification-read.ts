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
  readAt: Date
}>

/** 本人に宛てた通知を一件、既読にする。既読の時刻は、最初に読んだときのまま返す。 */
export class MarkSystemNotificationRead {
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

    const read = delivery.read(props.readAt)

    return read instanceof Error || read === delivery
      ? read
      : this.deps.deliveryRepository.save(read, props.guard)
  }
}
