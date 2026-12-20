import { describe, expect, test } from "vitest"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/policies/attachment-scan.policy"

describe("添付の内容の検査", () => {
  test("取り出しと紐付けを許すのは clean と unscanned だけ", () => {
    expect(AttachmentScanPolicy.isAccepted("clean")).toBe(true)
    expect(AttachmentScanPolicy.isAccepted("unscanned")).toBe(true)
    expect(AttachmentScanPolicy.isAccepted("pending")).toBe(false)
    expect(AttachmentScanPolicy.isAccepted("infected")).toBe(false)
    expect(AttachmentScanPolicy.isAccepted("failed")).toBe(false)
  })

  test("pending から結果へ進み、failed と unscanned はやり直しで pending へ戻る", () => {
    expect(AttachmentScanPolicy.canTransition("pending", "clean")).toBe(true)
    expect(AttachmentScanPolicy.canTransition("pending", "infected")).toBe(true)
    expect(AttachmentScanPolicy.canTransition("pending", "failed")).toBe(true)
    expect(AttachmentScanPolicy.canTransition("pending", "unscanned")).toBe(true)
    expect(AttachmentScanPolicy.canTransition("failed", "pending")).toBe(true)
    expect(AttachmentScanPolicy.canTransition("unscanned", "pending")).toBe(true)
    expect(AttachmentScanPolicy.canTransition("failed", "clean")).toBe(false)
    expect(AttachmentScanPolicy.canTransition("clean", "pending")).toBe(false)
    expect(AttachmentScanPolicy.canTransition("infected", "pending")).toBe(false)
    expect(AttachmentScanPolicy.canTransition("infected", "clean")).toBe(false)
  })

  test("検査を構成しない明示は true だけで、未知の値は誤り", () => {
    expect(AttachmentScanPolicy.parseNotConfigured(undefined)).toBe(false)
    expect(AttachmentScanPolicy.parseNotConfigured("")).toBe(false)
    expect(AttachmentScanPolicy.parseNotConfigured("false")).toBe(false)
    expect(AttachmentScanPolicy.parseNotConfigured("true")).toBe(true)
    expect(AttachmentScanPolicy.parseNotConfigured("yes")).toBeInstanceOf(Error)
  })

  test("理由の符号は書式に合うものだけを残す", () => {
    expect(AttachmentScanPolicy.normalizeReasonCode(undefined)).toBeNull()
    expect(AttachmentScanPolicy.normalizeReasonCode("timeout")).toBe("timeout")
    expect(AttachmentScanPolicy.normalizeReasonCode("Detected: X")).toBe("unrecognized")
  })
})
