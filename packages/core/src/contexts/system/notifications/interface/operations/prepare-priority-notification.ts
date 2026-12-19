import { SystemNotificationRepository } from "@/contexts/system/notifications/infrastructure/repositories/notifications/system-notification.repository"
import { NotificationDeliveryEntity } from "@/contexts/system/notifications/domain/entities/notification-delivery.entity"
import { NotificationMessageEntity } from "@/contexts/system/notifications/domain/entities/notification-message.entity"
import { NotificationDeliveryBatchValue } from "@/contexts/system/notifications/domain/values/notifications/notification-delivery-batch.value"

export function preparePriorityNotification(
  database: D1Database,
  input: Readonly<{
    kind: string
    source: { type: string; id: string }
    publicationKey: string
    title: string
    body: string
    at: Date
    recipients: readonly string[]
  }>,
) {
  const message = NotificationMessageEntity.create({
    id: crypto.randomUUID(),
    kind: input.kind,
    title: input.title,
    body: input.body,
    source: input.source,
    action: null,
    resourceScope: null,
    priority: "high",
    publicationKey: input.publicationKey,
    createdAt: input.at,
  })
  if (message instanceof Error) return message
  const deliveries = []
  for (const recipientAccountId of input.recipients) {
    const delivery = NotificationDeliveryEntity.create({
      id: crypto.randomUUID(),
      messageId: message.id,
      recipientAccountId,
      deliveredAt: input.at,
      readAt: null,
      dismissedAt: null,
    })
    if (delivery instanceof Error) return delivery
    deliveries.push(delivery)
  }
  const batch = NotificationDeliveryBatchValue.create(deliveries)
  if (batch instanceof Error) return batch
  return new SystemNotificationRepository({
    context: { env: { DB: database } },
  }).preparePublishBatch([{ message, deliveries: batch }])
}
