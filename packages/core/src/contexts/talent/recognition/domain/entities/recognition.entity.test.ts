import { expect, test } from "vitest"
import { RecognitionEntity } from "@open-base/core/talent/recognition/domain/entities/recognition.entity"

test("月をまたぐ取消は元の付与月と宛先を保持する", () => {
  const sender = crypto.randomUUID()
  const gift = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    recipient_id: crypto.randomUUID(),
    points: 100,
    message: "Support",
    reason: "Thanks",
    status: "given",
  } as const
  const end = new Date("2026-12-31T23:59:59.999Z")
  const start = new Date("2027-01-01T00:00:00.000Z")
  const prior = RecognitionEntity.change(null, gift, sender, end)
  if (!prior) {
    throw new Error("missing gift")
  }
  expect(prior.month).toBe("2026-12")
  expect(
    RecognitionEntity.change(null, { ...gift, id: crypto.randomUUID() }, sender, start)?.month,
  ).toBe("2027-01")
  const cancel = { ...gift, status: "cancelled", expected_revision: 1, reason: "Mistake" } as const
  expect(RecognitionEntity.change(toRecognitionRecord(prior), cancel, sender, start)?.month).toBe(
    "2026-12",
  )
  for (const change of [{ recipient_id: crypto.randomUUID() }, { message: "New" }, { points: 1 }]) {
    expect(
      RecognitionEntity.change(toRecognitionRecord(prior), { ...cancel, ...change }, sender, start),
    ).toBeNull()
  }
})

function toRecognitionRecord(value: RecognitionEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    recipient_id: value.recipientId,
    points: value.points,
    message: value.message,
    status: value.status,
    sender_id: value.senderId,
    month: value.month,
    reason: value.reason,
  }
}
