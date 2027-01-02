/** /system/notifications/unread-count */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { SystemNotificationUnavailableError } from "@/api/http/system/errors"
import { NotificationInbox } from "@open-base/core/messaging/notification/interface/queries/notification-inbox"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { systemFactory } from "@/api/http/system/system-factory"

// @authorization authenticated - 自分のAccount Deliveryだけを集計する
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const unreadCount = await new NotificationInbox(context).countUnread({
    recipientAccountId: context.var.userId,
  })
  if (unreadCount instanceof Error) {
    throw new SystemNotificationUnavailableError()
  }

  await new SystemOperationGuard(context).check(null)
  return context.json({ unread_count: unreadCount }, 200)
})
