/** /system/notifications */
import {
  SystemForbiddenError,
  SystemInvalidSessionError,
  SystemNotificationInvalidError,
  SystemNotificationRecipientNotFoundError,
  SystemNotificationUnavailableError,
} from "@/lib/system/errors"
import { PublishSystemNotification } from "@open-base/core/system/notification/application/notifications/publish-system-notification"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/lib/access/system-feature-permission"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { notificationSourceReferenceSchema } from "@open-base/core/system/notification/lib/notifications/notification-reference"
import { NotificationDeliveryBatchValue } from "@open-base/core/system/notification/domain/values/notifications/notification-delivery-batch.value"
import { NotificationDeliveryEntity } from "@open-base/core/system/notification/domain/entities/notification-delivery.entity"
import { NotificationMessageEntity } from "@open-base/core/system/notification/domain/entities/notification-message.entity"
import { SystemActiveAccountAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-active-account.adapter"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { selectVisibleSystemNotificationDeliveryIds } from "@/lib/system/operations/select-visible-system-notification-delivery-ids"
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
      offset: z.coerce.number().int().min(0).max(10_000).default(0),
    }),
  ),
  async (context) => {
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemInvalidSessionError()
    }
    const query = context.req.valid("query")
    const visibleDeliveryIds = await selectVisibleSystemNotificationDeliveryIds({
      database: context.env.DB,
      recipientAccountId: accountId.data,
      visibility: context.var.systemNotificationVisibility,
      ...(query.read === undefined ? {} : { read: query.read === "true" }),
    })
    if (visibleDeliveryIds instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    const systemNotificationRepository = new SystemNotificationRepository(context)
    const page = await systemNotificationRepository.findMany({
      recipientAccountId: accountId.data,
      read: query.read === undefined ? null : query.read === "true",
      limit: query.limit,
      offset: query.offset,
      visibleDeliveryIds,
    })
    if (page instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    return context.json(
      {
        notifications: page.items.map(({ delivery, message }) => ({
          id: delivery.id,
          message_id: message.id,
          kind: message.kind,
          title: message.title,
          body: message.body,
          source:
            message.source === null ? null : { type: message.source.type, id: message.source.id },
          action: message.action,
          resource_scope: message.resourceScope,
          priority: message.priority,
          delivered_at: delivery.deliveredAt.toISOString(),
          read_at: delivery.readAt?.toISOString() ?? null,
        })),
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
      recipient_account_ids: z
        .array(z.string().min(1).max(255).brand<"AccountId">())
        .min(1)
        .max(100),
      kind: z
        .string()
        .min(3)
        .max(100)
        .regex(/^[a-z][a-z0-9_-]{0,62}:[a-z][a-z0-9_-]*(?:[.:][a-z][a-z0-9_-]*)*$/u),
      title: z.string().min(1).max(200),
      body: z.string().min(1).max(10_000).nullable().default(null),
      source: z
        .object({
          type: z
            .string()
            .min(3)
            .max(100)
            .regex(/^[a-z][a-z0-9_-]{0,62}:[a-z][a-z0-9_-]*(?:[.:][a-z][a-z0-9_-]*)*$/u),
          id: z.string().min(1).max(512),
        })
        .strict()
        .nullable()
        .default(null),
      action: notificationSourceReferenceSchema.nullable().default(null),
      resource_scope: notificationSourceReferenceSchema.nullable().default(null),
      priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
    }),
  ),
  async (context) => {
    if (
      !context.var.permissions.has("system:admin") &&
      !context.var.permissions.has(SystemFeaturePermission.NOTIFICATION_SEND.key)
    ) {
      throw new SystemForbiddenError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const body = context.req.valid("json")
    const systemActiveAccountAdapter = new SystemActiveAccountAdapter(context)
    const recipientsAreActive = await systemActiveAccountAdapter.containsAll(
      body.recipient_account_ids,
    )
    if (recipientsAreActive instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    if (!recipientsAreActive) {
      throw new SystemNotificationRecipientNotFoundError()
    }
    const message = NotificationMessageEntity.create({
      id: crypto.randomUUID(),
      kind: body.kind,
      title: body.title,
      body: body.body,
      source: body.source,
      action: body.action,
      resourceScope: body.resource_scope,
      priority: body.priority,
      createdAt: now,
    })
    if (message instanceof Error) {
      throw new SystemNotificationInvalidError()
    }
    const deliveries = body.recipient_account_ids.map((recipientAccountId) =>
      NotificationDeliveryEntity.create({
        id: crypto.randomUUID(),
        messageId: message.id,
        recipientAccountId,
        deliveredAt: now,
        readAt: null,
        dismissedAt: null,
      }),
    )
    const invalidDelivery = deliveries.find((delivery) => delivery instanceof Error)
    if (invalidDelivery instanceof Error) {
      throw new SystemNotificationInvalidError()
    }
    const deliveryBatch = NotificationDeliveryBatchValue.create(deliveries)
    if (deliveryBatch instanceof Error) {
      throw new SystemNotificationInvalidError()
    }

    const notificationRepository = new SystemNotificationRepository(context)
    const publishSystemNotification = new PublishSystemNotification(context, {
      notificationRepository,
    })
    const publication = await publishSystemNotification.execute({
      message,
      deliveries: deliveryBatch,
    })
    if (publication instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    if (publication.kind === "rejected") {
      throw new SystemNotificationInvalidError()
    }

    return context.json(
      {
        message_id: message.id,
        delivery_ids: deliveryBatch.deliveries.map((delivery) => delivery.id),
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
    const accountId = zAccountId.safeParse(context.var.userId)
    if (!accountId.success) {
      throw new SystemInvalidSessionError()
    }
    const readAt = context.var.now()
    if (!Number.isSafeInteger(readAt.getTime())) {
      throw new SystemNotificationUnavailableError()
    }
    const systemNotificationRepository = new SystemNotificationRepository(context)
    const markedCount = await systemNotificationRepository.markAllDeliveriesRead(
      accountId.data,
      readAt,
    )
    if (markedCount instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }

    return context.json({ marked_count: markedCount }, 200)
  },
)
