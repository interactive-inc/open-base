import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/system-notification.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  InvalidNotificationDeliveryError,
  type InvalidNotificationDeliveryReason,
} from "@open-base/core/system/notification/domain/errors"
import type { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"

type Deps = Readonly<{
  notificationRepository: SystemNotificationRepository
}>

type Props = Readonly<{
  deliveryId: NotificationDeliveryEntity["id"]
  recipientAccountId: AccountIdValue["value"]
  readAt: Date
}>

type MarkSystemNotificationReadResult =
  | Readonly<{ kind: "marked"; delivery: NotificationDeliveryEntity }>
  | Readonly<{ kind: "not_found" }>
  | Readonly<{ kind: "rejected"; reason: InvalidNotificationDeliveryReason }>

/** Account所有境界を保ったままread receiptを単調に更新する。 */
export class MarkSystemNotificationRead {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<MarkSystemNotificationReadResult | Error> {
    if (!(props.readAt instanceof Date) || !Number.isFinite(props.readAt.getTime())) {
      return Object.freeze({ kind: "rejected" as const, reason: "invalid_shape" as const })
    }

    const delivery = await this.deps.notificationRepository.markDeliveryRead(props)

    if (delivery instanceof InvalidNotificationDeliveryError) {
      return Object.freeze({ kind: "rejected" as const, reason: delivery.reason })
    }

    if (delivery instanceof Error) {
      return delivery
    }

    if (delivery === null) {
      return Object.freeze({ kind: "not_found" as const })
    }

    return Object.freeze({ kind: "marked" as const, delivery })
  }
}
