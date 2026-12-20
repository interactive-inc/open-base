import { expect, test } from "vitest"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import {
  meetingOf,
  meetingVersionOf,
  minutesOf,
  now,
  signatureOf,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

const meeting = meetingOf()
const version = meetingVersionOf(meeting)

function minutesVersion(form: "paper" | "electronic", status: "draft" | "confirmed" = "draft") {
  const draft = MinutesEntity.change(null, minutesOf(meeting, { form }), {
    meeting: version,
    resolutions: [],
    signatures: [],
    decidedByHuman: true,
  })
  if (typeof draft === "string") throw new Error(draft)
  return { revision: 1, snapshot: { ...draft.snapshot, status } }
}

test("署名は議事録の最新の下書きの版に、出席した取締役か監査役の分を、議事録の形に合う方法で記録する", () => {
  const signer = meeting.attendees[2]!.id
  const context = { minutes: minutesVersion("electronic"), meeting: version, now }
  expect(MinutesSignatureEntity.record(signatureOf(meeting, signer, 1), context)).toBeInstanceOf(
    MinutesSignatureEntity,
  )
  expect(MinutesSignatureEntity.record(signatureOf(meeting, signer, 2), context)).toBe(
    "resolution_signature_target_invalid",
  )
  expect(
    MinutesSignatureEntity.record(signatureOf(meeting, signer, 1), {
      ...context,
      minutes: minutesVersion("electronic", "confirmed"),
    }),
  ).toBe("resolution_signature_target_invalid")
  expect(MinutesSignatureEntity.record(signatureOf(meeting, meeting.id, 1), context)).toBe(
    "resolution_signer_not_attendee",
  )
  expect(
    MinutesSignatureEntity.record(
      signatureOf(meeting, signer, 1, { method: "name_and_seal" }),
      context,
    ),
  ).toBe("resolution_signature_method_mismatch")
  expect(
    MinutesSignatureEntity.record(signatureOf(meeting, signer, 1), {
      ...context,
      minutes: minutesVersion("paper"),
    }),
  ).toBe("resolution_signature_method_mismatch")
  expect(
    MinutesSignatureEntity.record(signatureOf(meeting, signer, 1, { method: "name_and_seal" }), {
      ...context,
      minutes: minutesVersion("paper"),
    }),
  ).toBeInstanceOf(MinutesSignatureEntity)
  const late = signatureOf(meeting, signer, 1)
  expect(
    MinutesSignatureEntity.record(
      { ...late, verification: { ...late.verification, verified_at: "2027-07-01T00:00:00+09:00" } },
      context,
    ),
  ).toBe("resolution_signature_verified_in_future")
  expect(
    MinutesSignatureEntity.record(signatureOf(meeting, signer, 1), { ...context, minutes: null }),
  ).toBe("resolution_minutes_not_found")
})
