import type { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"

type Deps = Readonly<{
  notificationRepository: SystemNotificationRepository
}>

type Props = Readonly<{
  message: NotificationMessageEntity
  deliveries: NotificationDeliveryBatchValue
}>

export type PublishSystemNotificationCommand = Props

export type PublishSystemNotificationRejection =
  | "already_read"
  | "delivery_before_message"
  | "empty_deliveries"
  | "invalid_shape"
  | "message_mismatch"

export type PublishSystemNotificationResult =
  | Readonly<{ kind: "published" }>
  | Readonly<{ kind: "rejected"; reason: PublishSystemNotificationRejection }>

/** immutable Messageを具体的なAccount Deliveryへ不可分にfan-outする。 */
export class PublishSystemNotification {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  private static rejected(
    reason: PublishSystemNotificationRejection,
  ): PublishSystemNotificationResult {
    return Object.freeze({ kind: "rejected" as const, reason })
  }

  async execute(props: Props): Promise<PublishSystemNotificationResult | Error> {
    if (
      !(props.message instanceof NotificationMessageEntity) ||
      !(props.deliveries instanceof NotificationDeliveryBatchValue)
    ) {
      return PublishSystemNotification.rejected("invalid_shape")
    }
    if (props.deliveries.deliveries.length === 0) {
      return PublishSystemNotification.rejected("empty_deliveries")
    }

    const messageCreatedAt = props.message.createdAt.getTime()

    for (const delivery of props.deliveries.deliveries) {
      if (delivery.messageId !== props.message.id) {
        return PublishSystemNotification.rejected("message_mismatch")
      }
      if (delivery.isRead) return PublishSystemNotification.rejected("already_read")
      if (delivery.deliveredAt.getTime() < messageCreatedAt) {
        return PublishSystemNotification.rejected("delivery_before_message")
      }
    }

    const publicationError = await this.deps.notificationRepository.publish(
      props.message,
      props.deliveries,
    )
    if (publicationError instanceof Error) return publicationError

    return Object.freeze({ kind: "published" as const })
  }
}
