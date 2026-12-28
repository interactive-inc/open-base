import { test, expect } from "vitest"
import { MessageContentValue } from "@open-base/core/chat/conversations/domain/values/message-content.value"

test("本文の長さ、空の引用、各一覧の空欄と重複を区別する", () => {
  const props = {
    body: "あ".repeat(4000),
    quoteMessageId: null,
    attachmentIds: [],
    mentionUserIds: ["a"],
    notificationRecipientIds: ["a"],
  }
  expect(new MessageContentValue(props).invalidField).toBeNull()
  expect(new MessageContentValue({ ...props, body: props.body + "a" }).invalidField).toBe("body")
  expect(new MessageContentValue({ ...props, quoteMessageId: "" }).invalidField).toBe(
    "quoteMessageId",
  )
  for (const key of ["attachmentIds", "mentionUserIds", "notificationRecipientIds"]) {
    for (const ids of [[""], ["x", "x"]]) {
      expect(new MessageContentValue({ ...props, [key]: ids }).invalidField).toBe(key)
    }
  }
})
