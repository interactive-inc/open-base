import { productionSources, sourceText } from "@tests/sources"
import { describe, expect, test } from "vitest"
import { systemNotificationEmails } from "@open-base/core/database/schema/messaging/notification/email"
import { getTableConfig } from "drizzle-orm/sqlite-core"
import * as notificationSchema from "@open-base/core/database/schema/messaging/notification"

describe("System notification boundary", () => {
  test("旧 Notification / NotificationRead schemaを公開しない", () => {
    expect(notificationSchema).toHaveProperty("systemNotificationMessages")
    expect(notificationSchema).toHaveProperty("systemNotificationDeliveries")
  })

  test("受信箱だけで三つの表を使え、送信記録は同じ配信を参照する", () => {
    expect(Object.keys(notificationSchema).sort()).toEqual([
      "systemNotificationDeliveries",
      "systemNotificationMessages",
      "systemNotificationResourceScopes",
    ])
    const email = getTableConfig(systemNotificationEmails)
    expect(email.name).toBe("system_notification_emails")
    expect(email.foreignKeys[0]?.reference().foreignTable).toBe(
      notificationSchema.systemNotificationDeliveries,
    )
  })

  test("本番コードが旧 Notification / NotificationRead modelへ依存しない", () => {
    const violations = productionSources("system")
      .filter((file) => !file.endsWith(".test.ts") && !file.startsWith("test/"))
      .filter((file) => {
        const source = sourceText(file)

        return (
          source.includes("notification_reads") ||
          source.includes("notificationReads") ||
          source.includes("recipientUserId") ||
          /sqliteTable\(\s*["']notifications["']/.test(source)
        )
      })

    expect(violations).toEqual([])
  })
})
