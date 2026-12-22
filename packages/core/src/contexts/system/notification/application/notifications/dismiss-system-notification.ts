import type { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  InvalidNotificationDeliveryError,
  type InvalidNotificationDeliveryReason,
} from "@open-base/core/system/notification/domain/errors"
import type { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import type { NotificationDeliveryId } from "@open-base/core/system/notification/lib/notifications/notification-delivery-id"

type Deps = Readonly<{
  notificationRepository: SystemNotificationRepository
}>

type Props = Readonly<{
  deliveryId: NotificationDeliveryId
  recipientAccountId: AccountId
  dismissedAt: Date
}>

type DismissSystemNotificationResult =
  | Readonly<{ kind: "dismissed"; delivery: NotificationDeliveryEntity }>
  | Readonly<{ kind: "not_found" }>
  | Readonly<{ kind: "rejected"; reason: InvalidNotificationDeliveryReason }>

/** Account所有境界を保ったままDeliveryを一度だけ非表示へ遷移する。 */
export class DismissSystemNotification {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<DismissSystemNotificationResult | Error> {
    if (!(props.dismissedAt instanceof Date) || !Number.isFinite(props.dismissedAt.getTime())) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_shape" as const })
    }

    const delivery = await this.deps.notificationRepository.findDeliveryByIdForAccount(
      props.deliveryId,
      props.recipientAccountId,
    )

    if (delivery instanceof Error) {
      return delivery
    }

    if (delivery === null || delivery.isDismissed) {
      return Object.freeze({ kind: "not_found" as const })
    }

    const dismissed = delivery.dismiss(props.dismissedAt)

    if (dismissed instanceof InvalidNotificationDeliveryError) {
      return Object.freeze({ kind: "rejected" as const, reason: dismissed.reason })
    }

    const dismissedAt = dismissed.dismissedAt

    if (dismissedAt === null) {
      return new Error("System Notification dismissal time is missing")
    }

    const persisted = await this.deps.notificationRepository.dismissDelivery(
      dismissed.id,
      dismissed.recipientAccountId,
      dismissedAt,
    )

    if (persisted instanceof Error) {
      return persisted
    }

    if (!persisted) {
      return Object.freeze({ kind: "not_found" as const })
    }

    return Object.freeze({ kind: "dismissed" as const, delivery: dismissed })
  }
}
