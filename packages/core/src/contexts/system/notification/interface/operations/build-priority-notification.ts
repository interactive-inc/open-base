import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"

type Props = Readonly<{
  kind: string
  source: { type: string; id: string }
  publicationKey: string
  title: string
  body: string
  at: Date
  recipients: readonly string[]
}>

export class BuildPriorityNotification {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    const message = NotificationMessageEntity.create({
      id: this.c.var.uuid(),
      kind: props.kind,
      title: props.title,
      body: props.body,
      source: props.source,
      action: null,
      resourceScope: null,
      priority: "high",
      publicationKey: props.publicationKey,
      createdAt: props.at,
    })

    if (message instanceof Error) {
      return message
    }

    const deliveries = []

    for (const recipientAccountId of props.recipients) {
      const delivery = NotificationDeliveryEntity.create({
        id: this.c.var.uuid(),
        messageId: message.id,
        recipientAccountId,
        deliveredAt: props.at,
        readAt: null,
        dismissedAt: null,
      })

      if (delivery instanceof Error) {
        return delivery
      }

      deliveries.push(delivery)
    }

    const batch = NotificationDeliveryBatchValue.create(deliveries)

    if (batch instanceof Error) {
      return batch
    }

    return new SystemNotificationRepository(this.c).preparePublishBatch([
      { message, deliveries: batch },
    ])
  }
}
