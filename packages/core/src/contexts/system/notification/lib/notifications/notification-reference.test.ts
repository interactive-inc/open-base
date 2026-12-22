import { expect, test } from "vitest"
import { notificationSourceReferenceSchema } from "@open-base/core/system/notification/lib/notifications/notification-reference"

test("通知の発生元には名前空間と識別子が必要になる", () => {
  expect(
    notificationSourceReferenceSchema.safeParse({ type: "case:opened", id: "a" }).success,
  ).toBe(true)
  expect(notificationSourceReferenceSchema.safeParse({ type: "case:opened", id: "" }).success).toBe(
    false,
  )
})
