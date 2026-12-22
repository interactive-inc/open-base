import { expect, test } from "vitest"
import { isAttachmentStatus } from "@open-base/core/system/attachment/lib/attachments/attachment-status"

test("定義済みの添付状態だけを認める", () => {
  expect(isAttachmentStatus("linked")).toBe(true)
  expect(isAttachmentStatus("unknown")).toBe(false)
})
