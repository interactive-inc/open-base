import { describe, expect, test } from "vitest"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/services/attachment-scan.service"

const attachmentScanPolicy = new AttachmentScanPolicy()

describe("添付の内容の検査", () => {
  test("取り出しと紐付けを許すのは clean と unscanned だけ", () => {
    expect(attachmentScanPolicy.isAccepted("clean")).toBe(true)
    expect(attachmentScanPolicy.isAccepted("unscanned")).toBe(true)
    expect(attachmentScanPolicy.isAccepted("pending")).toBe(false)
    expect(attachmentScanPolicy.isAccepted("infected")).toBe(false)
    expect(attachmentScanPolicy.isAccepted("failed")).toBe(false)
  })

  test("pending から結果へ進み、failed と unscanned はやり直しで pending へ戻る", () => {
    expect(attachmentScanPolicy.canTransition("pending", "clean")).toBe(true)
    expect(attachmentScanPolicy.canTransition("pending", "infected")).toBe(true)
    expect(attachmentScanPolicy.canTransition("pending", "failed")).toBe(true)
    expect(attachmentScanPolicy.canTransition("pending", "unscanned")).toBe(true)
    expect(attachmentScanPolicy.canTransition("failed", "pending")).toBe(true)
    expect(attachmentScanPolicy.canTransition("unscanned", "pending")).toBe(true)
    expect(attachmentScanPolicy.canTransition("failed", "clean")).toBe(false)
    expect(attachmentScanPolicy.canTransition("clean", "pending")).toBe(false)
    expect(attachmentScanPolicy.canTransition("infected", "pending")).toBe(false)
    expect(attachmentScanPolicy.canTransition("infected", "clean")).toBe(false)
  })

  test("検査を構成しない明示は true だけで、未知の値は誤り", () => {
    expect(attachmentScanPolicy.parseNotConfigured(undefined)).toBe(false)
    expect(attachmentScanPolicy.parseNotConfigured("")).toBe(false)
    expect(attachmentScanPolicy.parseNotConfigured("false")).toBe(false)
    expect(attachmentScanPolicy.parseNotConfigured("true")).toBe(true)
    expect(attachmentScanPolicy.parseNotConfigured("yes")).toBeInstanceOf(Error)
  })

  test("理由の符号は書式に合うものだけを残す", () => {
    expect(attachmentScanPolicy.normalizeReasonCode(undefined)).toBeNull()
    expect(attachmentScanPolicy.normalizeReasonCode("timeout")).toBe("timeout")
    expect(attachmentScanPolicy.normalizeReasonCode("Detected: X")).toBe("unrecognized")
  })
})
