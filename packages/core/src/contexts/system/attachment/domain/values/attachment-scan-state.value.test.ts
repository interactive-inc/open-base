import { describe, expect, test } from "vitest"
import { AttachmentScanStateValue } from "@open-base/core/system/attachment/domain/values/attachment-scan-state.value"

type State = AttachmentScanStateValue["value"]

const accepted = (value: State) => new AttachmentScanStateValue({ value }).isAccepted

const canTransition = (from: State, to: State) =>
  new AttachmentScanStateValue({ value: from }).canTransitionTo(to)

describe("添付の内容の検査の状態", () => {
  test("取り出しと紐付けを許すのは clean と unscanned だけ", () => {
    expect(accepted("clean")).toBe(true)
    expect(accepted("unscanned")).toBe(true)
    expect(accepted("pending")).toBe(false)
    expect(accepted("infected")).toBe(false)
    expect(accepted("failed")).toBe(false)
  })

  test("pending から結果へ進み、failed と unscanned はやり直しで pending へ戻る", () => {
    expect(canTransition("pending", "clean")).toBe(true)
    expect(canTransition("pending", "infected")).toBe(true)
    expect(canTransition("pending", "failed")).toBe(true)
    expect(canTransition("pending", "unscanned")).toBe(true)
    expect(canTransition("pending", "pending")).toBe(false)
    expect(canTransition("failed", "pending")).toBe(true)
    expect(canTransition("unscanned", "pending")).toBe(true)
    expect(canTransition("failed", "clean")).toBe(false)
    expect(canTransition("clean", "pending")).toBe(false)
    expect(canTransition("infected", "pending")).toBe(false)
    expect(canTransition("infected", "clean")).toBe(false)
  })

  test("知らない状態は受け付けない", () => {
    expect(AttachmentScanStateValue.isValid("clean")).toBe(true)
    expect(AttachmentScanStateValue.isValid("unknown")).toBe(false)
  })
})
