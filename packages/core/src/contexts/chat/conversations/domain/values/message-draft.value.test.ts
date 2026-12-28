import { test, expect } from "vitest"
import { MessageDraftValue } from "@open-base/core/chat/conversations/domain/values/message-draft.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

test("再送時の並びを吸収し、本人と退出者には通知しない", async () => {
  const draft = new MessageDraftValue({
    body: "本文",
    attachmentIds: ["2", "1", "1"],
    mentionUserIds: ["b", "a", "b"],
  })
  expect(await draft.digest()).toBe(
    await toSha256Hex(JSON.stringify(["本文", null, ["1", "2"], ["a", "b"]])),
  )
  expect(draft.attachmentIds).toEqual(["2", "1"])
  const input = { members: ["a", "b", "c"], sender: "a", quotedAuthor: "c" }
  expect(draft.recipients(input)).toEqual(["b", "c"])
  expect(draft.recipients({ ...input, quotedAuthor: "d" })).toEqual(["b"])
  expect(draft.recipients({ ...input, members: ["a"] })).toBeNull()
})
test("添付の置き換え、二重使用、他人・他室の添付を拒否する", () => {
  const draft = new MessageDraftValue({ body: "", attachmentIds: ["1", "2"], mentionUserIds: [] })
  const item = { id: "1", channelId: "x", uploadedByUserId: "a", messageId: null }
  const input = { channelId: "x", userId: "a" }
  expect(draft.acceptsAttachments({ ...input, attachments: [item, { ...item, id: "2" }] })).toBe(
    true,
  )
  for (const changes of [
    { id: "3" },
    { id: "1" },
    { messageId: "used" },
    { uploadedByUserId: "b" },
    { channelId: "y" },
  ]) {
    expect(
      draft.acceptsAttachments({ ...input, attachments: [item, { ...item, id: "2", ...changes }] }),
    ).toBe(false)
  }
})
