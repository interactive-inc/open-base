/** /system/notifications */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import {
  SystemForbiddenError,
  SystemNotificationInvalidError,
  SystemNotificationRecipientNotFoundError,
  SystemNotificationUnavailableError,
} from "@/api/http/system/errors"
import { MarkAllSystemNotificationsRead } from "@open-base/core/messaging/notification/application/mark-all-system-notifications-read"
import { PublishSystemNotification } from "@open-base/core/messaging/notification/application/publish-system-notification"
import { SystemFeaturePermission } from "@open-base/core/access/authorization/permissions"
import { AuthorizeNotificationSender } from "@/api/http/notifications/authorize-notification-sender"
import { notificationKindInputSchema } from "@/api/http/notifications/notification-kind-input"
import { notificationReferenceInputSchema } from "@/api/http/notifications/notification-reference-input"
import { toNotificationResponse } from "@/api/http/notifications/to-notification-response"
import { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"
import { NotificationInbox } from "@open-base/core/messaging/notification/interface/queries/notification-inbox"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"
import { NotFoundError, ForbiddenError, ValidationError } from "@open-base/core/lib/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization authenticated - 自分のAccount Deliveryだけを読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z.object({
      read: z.enum(["true", "false"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }),
  ),
  async (context) => {
    const query = context.req.valid("query")
    const page = await new NotificationInbox(context).list({
      recipientAccountId: context.var.userId,
      read: query.read === undefined ? null : query.read === "true",
      limit: query.limit,
      offset: query.offset,
    })
    if (page instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    await new SystemOperationGuard(context).check(null)
    return context.json(
      {
        notifications: page.items.map(toNotificationResponse),
        total: page.total,
        limit: query.limit,
        offset: query.offset,
      },
      200,
    )
  },
)

// @authorization permission notification:send - 任意のactive System Accountへ配信する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "json",
    z.object({
      recipient_account_ids: z.array(z.string().min(1).max(255)).min(1).max(100),
      kind: notificationKindInputSchema,
      title: z.string().min(1).max(200),
      body: z.string().min(1).max(20_000).nullable().default(null),
      source: notificationReferenceInputSchema.nullable().default(null),
      action: notificationReferenceInputSchema.nullable().default(null),
      resource_scope: notificationReferenceInputSchema.nullable().default(null),
      priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
    }),
  ),
  async (context) => {
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const authorizeSender = new AuthorizeNotificationSender(context)
    const sender = await authorizeSender.execute({
      authentication: context.var.bearerReadAuthentication,
      permissions: ["system:admin", SystemFeaturePermission.NOTIFICATION_SEND.key],
    })
    if (sender instanceof ForbiddenError) {
      throw new SystemForbiddenError()
    }
    if (sender instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    const body = context.req.valid("json")
    const messageRepository = new NotificationMessageRepository(sender)
    const publish = new PublishSystemNotification(sender, { messageRepository })
    const published = await publish.execute({
      recipientAccountIds: body.recipient_account_ids,
      kind: body.kind,
      title: body.title,
      body: body.body,
      source: body.source,
      action: body.action,
      resourceScope: body.resource_scope,
      priority: body.priority,
      sender: { accountId: context.var.userId, label: null },
      createdAt: now,
    })
    if (published instanceof ValidationError) {
      throw new SystemNotificationInvalidError()
    }
    if (published instanceof NotFoundError) {
      throw new SystemNotificationRecipientNotFoundError()
    }
    if (published instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    return context.json(
      {
        message_id: published.id,
        delivery_ids: published.recipients.map((recipient) => recipient.id),
      },
      201,
    )
  },
)

// @authorization authenticated - 自分の未読Deliveryを一括で既読にする
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", z.object({ read: z.literal(true) })),
  async (context) => {
    const readAt = context.var.now()
    if (!Number.isSafeInteger(readAt.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const deliveryRepository = new NotificationDeliveryRepository(context)
    const markAllRead = new MarkAllSystemNotificationsRead(context, { deliveryRepository })
    const markedCount = await markAllRead.execute({
      guard: new SystemOperationGuard(context).recipient(),
      recipientAccountId: context.var.userId,
      readAt,
    })
    await new SystemOperationGuard(context).check(null, markedCount)
    if (markedCount instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    return context.json({ marked_count: markedCount }, 200)
  },
)
