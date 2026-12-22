/** /system/notifications/:notification */
import {
  SystemInvalidSessionError,
  SystemNotificationNotFoundError,
  SystemNotificationTransitionInvalidError,
  SystemNotificationUnavailableError,
} from "@/lib/system/errors"
import { DismissSystemNotification } from "@open-base/core/system/notification/application/notifications/dismiss-system-notification"
import { MarkSystemNotificationRead } from "@open-base/core/system/notification/application/notifications/mark-system-notification-read"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { selectVisibleSystemNotificationDeliveryIds } from "@/lib/system/operations/select-visible-system-notification-delivery-ids"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization owner - 自分のAccount Deliveryだけを読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "param",
    z.object({ notification: z.string().min(1).max(255).brand<"NotificationDeliveryId">() }),
  ),
  async (context) => {
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemInvalidSessionError()
    }
    const deliveryId = context.req.valid("param").notification
    const visibleDeliveryIds = await selectVisibleSystemNotificationDeliveryIds({
      database: context.env.DB,
      recipientAccountId: accountId.data,
      visibility: context.var.systemNotificationVisibility,
      deliveryId,
    })
    if (visibleDeliveryIds instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    if (visibleDeliveryIds !== null && !visibleDeliveryIds.includes(deliveryId)) {
      throw new SystemNotificationNotFoundError()
    }
    const systemNotificationRepository = new SystemNotificationRepository(context)
    const notification = await systemNotificationRepository.findByDeliveryIdForAccount(
      deliveryId,
      accountId.data,
    )
    if (notification instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    if (notification === null) {
      throw new SystemNotificationNotFoundError()
    }

    return context.json(
      {
        id: notification.delivery.id,
        message_id: notification.message.id,
        kind: notification.message.kind,
        title: notification.message.title,
        body: notification.message.body,
        source:
          notification.message.source === null
            ? null
            : {
                type: notification.message.source.type,
                id: notification.message.source.id,
              },
        action: notification.message.action,
        resource_scope: notification.message.resourceScope,
        priority: notification.message.priority,
        delivered_at: notification.delivery.deliveredAt.toISOString(),
        read_at: notification.delivery.readAt?.toISOString() ?? null,
      },
      200,
    )
  },
)

// @authorization owner - 自分のAccount Deliveryだけを単調に既読化する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "param",
    z.object({ notification: z.string().min(1).max(255).brand<"NotificationDeliveryId">() }),
  ),
  zValidator("json", z.object({ read: z.literal(true) })),
  async (context) => {
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemInvalidSessionError()
    }
    const readAt = context.var.now()
    if (!Number.isSafeInteger(readAt.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const notificationRepository = new SystemNotificationRepository(context)
    const markSystemNotificationRead = new MarkSystemNotificationRead(context, {
      notificationRepository,
    })
    const transition = await markSystemNotificationRead.execute({
      deliveryId: context.req.valid("param").notification,
      recipientAccountId: accountId.data,
      readAt,
    })
    if (transition instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    if (transition.kind === "not_found") {
      throw new SystemNotificationNotFoundError()
    }
    if (transition.kind === "rejected") {
      throw new SystemNotificationTransitionInvalidError()
    }

    return context.json(
      {
        id: transition.delivery.id,
        read_at: transition.delivery.readAt?.toISOString() ?? null,
      },
      200,
    )
  },
)

// @authorization owner - 自分のAccount Deliveryだけを非表示にする
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "param",
    z.object({ notification: z.string().min(1).max(255).brand<"NotificationDeliveryId">() }),
  ),
  async (context) => {
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemInvalidSessionError()
    }
    const dismissedAt = context.var.now()
    if (!Number.isSafeInteger(dismissedAt.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const notificationRepository = new SystemNotificationRepository(context)
    const dismissSystemNotification = new DismissSystemNotification(context, {
      notificationRepository,
    })
    const transition = await dismissSystemNotification.execute({
      deliveryId: context.req.valid("param").notification,
      recipientAccountId: accountId.data,
      dismissedAt,
    })
    if (transition instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    if (transition.kind === "not_found") {
      throw new SystemNotificationNotFoundError()
    }
    if (transition.kind === "rejected") {
      throw new SystemNotificationTransitionInvalidError()
    }

    return context.body(null, 204)
  },
)
