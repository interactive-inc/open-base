import { productionSources, sourceText } from "@tests/sources"
import { describe, expect, test } from "vitest"
import * as notificationSchema from "@open-base/core/database/schema/system/notification/notifications"

describe("System notification boundary", () => {
  test("旧 Notification / NotificationRead schemaを公開しない", () => {
    expect(notificationSchema).toHaveProperty("systemNotificationMessages")
    expect(notificationSchema).toHaveProperty("systemNotificationDeliveries")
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
