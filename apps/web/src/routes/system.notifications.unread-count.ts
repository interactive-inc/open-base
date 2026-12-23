/** /system/notifications/unread-count */
import {
  SystemInvalidSessionError,
  SystemNotificationUnavailableError,
} from "@/api/http/system/errors"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/system-notification.repository"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

// @authorization authenticated - 自分のAccount Deliveryだけを集計する
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const accountId = zAccountId.safeParse(context.var.userId)
  if (!accountId.success) {
    throw new SystemInvalidSessionError()
  }
  const systemNotificationRepository = new SystemNotificationRepository(context)
  const unreadCount = await systemNotificationRepository.countUnreadForAccount(accountId.data)
  if (unreadCount instanceof Error) {
    throw new SystemNotificationUnavailableError()
  }

  return context.json({ unread_count: unreadCount }, 200)
})
