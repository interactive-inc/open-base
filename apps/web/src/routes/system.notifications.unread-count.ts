/** /system/notifications/unread-count */
import { SystemNotificationUnavailableError } from "@/api/http/system/errors"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/system-notification.repository"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization authenticated - 自分のAccount Deliveryだけを集計する
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const systemNotificationRepository = new SystemNotificationRepository(context)
  const unreadCount = await systemNotificationRepository.countUnreadForAccount(context.var.userId)
  if (unreadCount instanceof Error) {
    throw new SystemNotificationUnavailableError()
  }

  return context.json({ unread_count: unreadCount }, 200)
})
