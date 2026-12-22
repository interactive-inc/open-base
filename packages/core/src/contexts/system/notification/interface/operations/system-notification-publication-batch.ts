import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"
import { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"

type Reference = Readonly<{ type: string; id: string }>

type SystemNotificationPublicationInput = Readonly<{
  message: Readonly<{
    id: string
    kind: string
    title: string
    body: string | null
    source: Reference | null
    action: Reference | null
    resourceScope: Reference | null
    priority: "low" | "normal" | "high" | "critical"
    publicationKey: string | null
    createdAt: Date
  }>
  deliveries: ReadonlyArray<Readonly<{ id: string; recipientAccountId: string; deliveredAt: Date }>>
}>

type Props = Readonly<{
  inputs: readonly SystemNotificationPublicationInput[]
}>

/** 呼び出し側の業務statementと同じD1 batchに追加するportableなSystem通知操作。 */
export class SystemNotificationPublicationBatch {
  constructor(private readonly c: Context) {}
  execute(props: Props): readonly D1PreparedStatement[] | Error {
    const publications = []

    for (const publication of props.inputs) {
      const message = NotificationMessageEntity.create(publication.message)

      if (message instanceof Error) {
        return message
      }

      const deliveries = []

      for (const candidate of publication.deliveries) {
        const delivery = NotificationDeliveryEntity.create({
          ...candidate,
          messageId: message.id,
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

      publications.push({ message, deliveries: batch })
    }

    const notifications = new SystemNotificationRepository(this.c)

    return notifications.preparePublishBatch(publications)
  }
}
