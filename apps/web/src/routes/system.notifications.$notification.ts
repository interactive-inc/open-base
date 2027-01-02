/** /system/notifications/:notification */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import {
  SystemNotificationNotFoundError,
  SystemNotificationTransitionInvalidError,
  SystemNotificationUnavailableError,
} from "@/api/http/system/errors"
import { DismissSystemNotification } from "@open-base/core/messaging/notification/application/dismiss-system-notification"
import { MarkSystemNotificationRead } from "@open-base/core/messaging/notification/application/mark-system-notification-read"
import { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"
import { NotificationInbox } from "@open-base/core/messaging/notification/interface/queries/notification-inbox"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { toNotificationResponse } from "@/api/http/notifications/to-notification-response"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization owner - 自分のAccount Deliveryだけを読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ notification: z.string().min(1).max(255) })),
  async (context) => {
    const notification = await new NotificationInbox(context).find({
      deliveryId: context.req.valid("param").notification,
      recipientAccountId: context.var.userId,
    })
    if (notification instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    await new SystemOperationGuard(context).check(null)
    if (notification === null) {
      throw new SystemNotificationNotFoundError()
    }

    return context.json(toNotificationResponse(notification), 200)
  },
)

// @authorization owner - 自分のAccount Deliveryだけを単調に既読化する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ notification: z.string().min(1).max(255) })),
  zValidator("json", z.object({ read: z.literal(true) })),
  async (context) => {
    const readAt = context.var.now()
    if (!Number.isSafeInteger(readAt.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const deliveryRepository = new NotificationDeliveryRepository(context)
    const markRead = new MarkSystemNotificationRead(context, { deliveryRepository })
    const read = await markRead.execute({
      guard: new SystemOperationGuard(context).recipient(),
      deliveryId: context.req.valid("param").notification,
      recipientAccountId: context.var.userId,
      readAt,
    })
    await new SystemOperationGuard(context).check(null, read)
    if (read instanceof NotFoundError) {
      throw new SystemNotificationNotFoundError()
    }
    if (read instanceof ConflictError) {
      throw new SystemNotificationTransitionInvalidError()
    }
    if (read instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    return context.json({ id: read.id, read_at: read.readAt?.toISOString() ?? null }, 200)
  },
)

// @authorization owner - 自分のAccount Deliveryだけを非表示にする
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", z.object({ notification: z.string().min(1).max(255) })),
  async (context) => {
    const dismissedAt = context.var.now()
    if (!Number.isSafeInteger(dismissedAt.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const deliveryRepository = new NotificationDeliveryRepository(context)
    const dismiss = new DismissSystemNotification(context, { deliveryRepository })
    const dismissed = await dismiss.execute({
      guard: new SystemOperationGuard(context).recipient(),
      deliveryId: context.req.valid("param").notification,
      recipientAccountId: context.var.userId,
      dismissedAt,
    })
    await new SystemOperationGuard(context).check(null, dismissed)
    if (dismissed instanceof NotFoundError) {
      throw new SystemNotificationNotFoundError()
    }
    if (dismissed instanceof ConflictError) {
      throw new SystemNotificationTransitionInvalidError()
    }
    if (dismissed instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    return context.body(null, 204)
  },
)
