import { expect, test } from "vitest"
import { AttachmentScanEntity } from "@open-base/core/system/attachment/domain/entities/attachment-scan.entity"

const at = new Date("2026-09-01T00:00:00.000Z")

const pending = new AttachmentScanEntity({
  attachmentId: "attachment",
  state: "pending",
  revision: 1,
  reasonCode: null,
  updatedAt: at,
})

test("理由の符号は書式に合うものだけを残す", () => {
  expect(pending.transition("clean", null, at)).toMatchObject({ reasonCode: null })
  expect(pending.transition("failed", "timeout", at)).toMatchObject({ reasonCode: "timeout" })
  expect(pending.transition("infected", "Detected: X", at)).toMatchObject({
    reasonCode: "unrecognized",
  })
})

test("版を一つ進め、更新の時刻は戻さない", () => {
  expect(pending.transition("clean", null, new Date(at.getTime() - 1))).toMatchObject({
    state: "clean",
    revision: 2,
    updatedAt: at,
  })
})

test("許さない遷移は誤りとして返す", () => {
  expect(pending.transition("pending", null, at)).toMatchObject({
    code: "attachment_scan_transition_invalid",
  })
})
