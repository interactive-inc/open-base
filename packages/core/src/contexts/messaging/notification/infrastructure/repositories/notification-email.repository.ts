import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotificationEmailSql } from "@open-base/core/access/identity/interface/queries/notification-email-sql"
import { systemNotificationEmails as emails } from "@open-base/core/database/schema/messaging/notification/email"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { and, eq, sql } from "drizzle-orm"

/** 未読の配信を選び、送信直前に宛先と未読を再検査する。 */
export class NotificationEmailRepository {
  constructor(private readonly c: Context) {}

  private address() {
    return new NotificationEmailSql().execute({ accountId: sql`d.recipient_account_id` })
  }

  async pending(since: Date, now: Date) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`
      SELECT d.id, ${this.address()} AS email
      FROM system_notification_deliveries d
      WHERE d.delivered_at BETWEEN ${since.getTime()} AND ${now.getTime()}
      AND d.read_at IS NULL AND d.dismissed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM system_notification_emails e WHERE e.delivery_id=d.id)
      AND NOT EXISTS (SELECT 1 FROM system_notification_resource_scopes s WHERE s.message_id=d.message_id)
      AND ${this.address()} IS NOT NULL
      ORDER BY d.delivered_at,d.id LIMIT 25`,
    ).all<{ id: string; email: string }>()

    return rows.results
  }

  async claim(id: string, email: string, now: Date) {
    const result = await toD1Statement(
      this.c.env.DB,
      sql`
      INSERT INTO system_notification_emails(delivery_id,claimed_at,state)
      SELECT d.id,${now.getTime()},'sending' FROM system_notification_deliveries d
      WHERE d.id=${id} AND d.read_at IS NULL AND d.dismissed_at IS NULL
      AND ${this.address()}=${email}
      ON CONFLICT(delivery_id) DO NOTHING RETURNING delivery_id`,
    ).first()

    return result !== null
  }

  async finish(id: string, state: "accepted" | "unknown") {
    await this.c.var.database
      .update(emails)
      .set({ state })
      .where(and(eq(emails.deliveryId, id), eq(emails.state, "sending")))
      .run()
  }
}
