import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { z } from "zod"
import { zValidator } from "@hono/zod-validator"
import { DirectMessages } from "@open-base/core/messaging/notification/interface/queries/direct-messages"
import { PublishSystemNotification } from "@open-base/core/messaging/notification/application/publish-system-notification"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"
import { ForbiddenError, NotFoundError, ValidationError } from "@open-base/core/lib/errors"
import { AuthorizeNotificationSender } from "@/api/http/notifications/authorize-notification-sender"
import { directMessageInput } from "@/api/http/notifications/direct-message-input"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import {
  SystemForbiddenError,
  SystemNotificationInvalidError,
  SystemNotificationNotFoundError,
  SystemNotificationRecipientNotFoundError,
  SystemNotificationTransitionInvalidError,
  SystemNotificationUnavailableError,
} from "@/api/http/system/errors"

// @authorization owner - 自分の受信箱か、自分が参加する会話だけを返す
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator(
    "query",
    z.strictObject({
      thread_id: z.uuid().lowercase().optional(),
      unread: z.enum(["true", "false"]).optional(),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      offset: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
    }),
  ),
  async (c) => {
    const query = c.req.valid("query")
    const messages = new DirectMessages(c)
    const data = await messages.execute({
      accountId: c.var.userId,
      threadId: query.thread_id,
      unread: query.unread === "true",
      limit: query.limit + 1,
      offset: query.offset,
    })
    await new SystemOperationGuard(c).check(null)
    return c.json({
      messages: data.slice(0, query.limit),
      next_offset: data.length > query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission notification:send - 返信先は自分が参加する会話の相手に固定する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("json", directMessageInput),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new SystemNotificationInvalidError()
    }
    const authorizeSender = new AuthorizeNotificationSender(c)
    const sender = await authorizeSender.execute({
      authentication: c.var.bearerReadAuthentication,
      permissions: ["notification:send", "system:admin"],
    })
    if (sender instanceof ForbiddenError) {
      throw new SystemForbiddenError()
    }
    if (sender instanceof Error) {
      throw new SystemNotificationUnavailableError()
    }
    const input = c.req.valid("json")
    const accountId = c.var.userId
    const publicationKey = `direct:${accountId}:${key.data}`
    const messages = new DirectMessages(sender)
    const previous = await messages.published(publicationKey)
    if (!previous) {
      const last =
        "thread_id" in input
          ? (
              await messages.execute({ accountId, threadId: input.thread_id, limit: 1, offset: 0 })
            )[0]
          : undefined
      const recipient =
        "recipient_account_id" in input
          ? input.recipient_account_id
          : last?.sender_account_id === accountId
            ? last.recipient_account_id
            : last?.sender_account_id
      const title = "title" in input ? input.title : last?.title
      if (!recipient || !title) {
        throw new SystemNotificationNotFoundError()
      }
      const messageRepository = new NotificationMessageRepository(sender)
      const publish = new PublishSystemNotification(sender, { messageRepository })
      const result = await publish.execute({
        recipientAccountIds: [recipient],
        kind: "system:message",
        title,
        body: input.body,
        source: {
          type: "system:thread",
          id: "thread_id" in input ? input.thread_id : sender.var.uuid(),
        },
        action: last ? { type: "system:message", id: last.message_id } : null,
        sender: { accountId, label: null },
        publicationKey,
        createdAt: sender.var.now(),
      })
      if (result instanceof ValidationError) {
        throw new SystemNotificationInvalidError()
      }
      if (result instanceof NotFoundError) {
        throw new SystemNotificationRecipientNotFoundError()
      }
      if (result instanceof Error) {
        throw new SystemNotificationUnavailableError()
      }
    }
    const saved = previous ?? (await messages.published(publicationKey))
    if (!saved) {
      throw new SystemNotificationUnavailableError()
    }
    if (
      saved.body !== input.body ||
      ("thread_id" in input
        ? saved.reply_to === null || saved.thread_id !== input.thread_id
        : saved.reply_to !== null ||
          saved.recipient_account_id !== input.recipient_account_id ||
          saved.title !== input.title)
    ) {
      throw new SystemNotificationTransitionInvalidError()
    }
    return c.json({ thread_id: saved.thread_id, message_id: saved.message_id }, 201)
  },
)
