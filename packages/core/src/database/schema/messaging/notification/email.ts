import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { systemNotificationDeliveries } from "@open-base/core/database/schema/messaging/notification"

/** 新着メールを送る場合だけ使う。配信ごとに送信を一度だけ引き受ける。 */
export const systemNotificationEmails = sqliteTable(
  "system_notification_emails",
  {
    deliveryId: text("delivery_id")
      .primaryKey()
      .references(() => systemNotificationDeliveries.id, { onDelete: "restrict" }),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }).notNull(),
    state: text("state", { enum: ["sending", "accepted", "unknown"] }).notNull(),
  },
  (table) => [
    check(
      "system_notification_email_state",
      sql`${table.state} IN ('sending','accepted','unknown')`,
    ),
  ],
)
