import type { InboxNotification } from "@open-base/core/messaging/notification/interface/queries/inbox-notification"

/** 受信箱の一件の応答。一覧と一件の取得で同じ形を返す。 */
export function toNotificationResponse(notification: InboxNotification) {
  return {
    id: notification.id,
    message_id: notification.messageId,
    kind: notification.kind,
    title: notification.title,
    body: notification.body,
    source: notification.source,
    action: notification.action,
    resource_scope: notification.resourceScope,
    priority: notification.priority,
    sender:
      notification.sender === null
        ? null
        : { account_id: notification.sender.accountId, label: notification.sender.label },
    delivered_at: notification.deliveredAt.toISOString(),
    read_at: notification.readAt?.toISOString() ?? null,
  }
}
