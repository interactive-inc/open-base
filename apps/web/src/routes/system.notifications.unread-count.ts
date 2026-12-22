/** /system/notifications/unread-count */
import { SystemInvalidSessionError, SystemNotificationUnavailableError } from "@/lib/system/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { selectVisibleSystemNotificationDeliveryIds } from "@/lib/system/operations/select-visible-system-notification-delivery-ids"

// @authorization authenticated - 自分のAccount Deliveryだけを集計する
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  const accountId = zAccountId.safeParse(context.var.userId)
  if (!accountId.success) {
    throw new SystemInvalidSessionError()
  }
  const visibleDeliveryIds = await selectVisibleSystemNotificationDeliveryIds({
    database: context.env.DB,
    recipientAccountId: accountId.data,
    visibility: context.var.systemNotificationVisibility,
    read: false,
  })
  if (visibleDeliveryIds instanceof Error) {
    throw new SystemNotificationUnavailableError()
  }
  const systemNotificationRepository = new SystemNotificationRepository(context)
  const unreadCount = await systemNotificationRepository.countUnreadForAccount(
    accountId.data,
    visibleDeliveryIds,
  )
  if (unreadCount instanceof Error) {
    throw new SystemNotificationUnavailableError()
  }

  return context.json({ unread_count: unreadCount }, 200)
})
