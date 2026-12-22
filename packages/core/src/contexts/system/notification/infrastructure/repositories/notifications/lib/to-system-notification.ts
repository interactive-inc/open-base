import { type SystemNotification } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"
import { toSystemNotificationDelivery } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification-delivery"
import { toSystemNotificationMessage } from "@open-base/core/system/notification/infrastructure/repositories/notifications/lib/to-system-notification-message"

export function toSystemNotification(row: unknown): SystemNotification | Error {
  if (typeof row !== "object" || row === null || Array.isArray(row)) {
    return new Error("System Notification row is invalid")
  }

  const values = row as Record<string, unknown>
  const delivery = toSystemNotificationDelivery({
    id: values.delivery_id,
    message_id: values.message_id,
    recipient_account_id: values.recipient_account_id,
    delivered_at: values.delivered_at,
    read_at: values.read_at,
    dismissed_at: values.dismissed_at,
  })
  if (delivery instanceof Error) {
    return delivery
  }

  const message = toSystemNotificationMessage({
    id: values.message_id_value,
    kind: values.kind,
    title: values.title,
    body: values.body,
    source_type: values.source_type,
    source_id: values.source_id,
    priority: values.priority,
    action_type: values.action_type,
    action_id: values.action_id,
    dedupe_key: values.dedupe_key,
    resource_type: values.resource_type,
    resource_id: values.resource_id,
    created_at: values.created_at,
  })
  if (message instanceof Error) {
    return message
  }
  if (message.id !== delivery.messageId) {
    return new Error("System Notification Message and Delivery do not match")
  }

  return Object.freeze({ message, delivery })
}
