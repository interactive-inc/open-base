import { type NotificationDeliveryId } from "@open-base/core/system/notification/lib/notifications/notification-delivery-id"
import { type AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export function prepareNotificationSelect(
  database: D1Database,
  deliveryId: NotificationDeliveryId,
  recipientAccountId: AccountId,
): D1PreparedStatement {
  return toD1Statement(
    database,
    sql`SELECT
         delivery.id AS delivery_id,
         delivery.message_id,
         delivery.recipient_account_id,
         delivery.delivered_at,
         delivery.read_at,
         delivery.dismissed_at,
         message.id AS message_id_value,
         message.kind,
         message.title,
         message.body,
         message.source_type,
         message.source_id,
         message.priority,
         message.action_type,
         message.action_id,
         message.dedupe_key,
         scope.resource_type,
         scope.resource_id,
         message.created_at
       FROM system_notification_deliveries AS delivery
       INNER JOIN system_notification_messages AS message ON message.id = delivery.message_id
       LEFT JOIN system_notification_resource_scopes AS scope ON scope.message_id = message.id
       WHERE delivery.id = ${deliveryId} AND delivery.recipient_account_id = ${recipientAccountId}
         AND delivery.dismissed_at IS NULL
       LIMIT 1`,
  )
}
