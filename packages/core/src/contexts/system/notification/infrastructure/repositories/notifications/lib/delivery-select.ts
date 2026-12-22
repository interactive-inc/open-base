import { type NotificationDeliveryId } from "@open-base/core/system/notification/lib/notifications/notification-delivery-id"
import { type AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export function prepareDeliverySelect(
  database: D1Database,
  deliveryId: NotificationDeliveryId,
  recipientAccountId: AccountId,
): D1PreparedStatement {
  return toD1Statement(
    database,
    sql`SELECT id, message_id, recipient_account_id, delivered_at, read_at, dismissed_at
       FROM system_notification_deliveries
       WHERE id = ${deliveryId} AND recipient_account_id = ${recipientAccountId} AND dismissed_at IS NULL
       LIMIT 1`,
  )
}
