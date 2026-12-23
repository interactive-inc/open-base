import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import { MinutesSignatureValue } from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"
import {
  auditBoardMeetingOf,
  changeMinutes,
  meetingOf,
  meetingVersionOf,
  minutesOf,
  now,
  saved,
  signatureOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const meeting = meetingOf()
const version = meetingVersionOf(meeting)

function minutesVersion(form: "paper" | "electronic", status: "draft" | "confirmed" = "draft") {
  const draft = saved(
    changeMinutes(null, minutesOf(meeting, { form }), {
      meeting: version,
      resolutions: [],
      signatures: [],
      decidedByHuman: true,
    }),
  )
  return new MinutesEntity({
    ...draft,
    version: new MinutesChangeValue({ ...draft.version, status }),
  })
}

/** 送られた署名を記録する。 */
const record = (
  fields: ConstructorParameters<typeof MinutesSignatureValue>[0],
  facts: Parameters<typeof MinutesSignatureEntity.record>[1],
) => MinutesSignatureEntity.record(new MinutesSignatureValue(fields), facts)

test("署名は議事録の最新の下書きの版に、出席した取締役か監査役の分を、議事録の形に合う方法で記録する", () => {
  const signer = meeting.attendees[2]!.id
  const context = { minutes: minutesVersion("electronic"), meeting: version, now }
  expect(record(signatureOf(meeting, signer, 1), context)).toBeInstanceOf(MinutesSignatureEntity)
  const resolutionSignatureTargetInvalid = record(signatureOf(meeting, signer, 2), context)
  expect(resolutionSignatureTargetInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionSignatureTargetInvalid).toMatchObject({
    code: "resolution_signature_target_invalid",
  })
  const resolutionSignatureTargetInvalid2 = record(signatureOf(meeting, signer, 1), {
    ...context,
    minutes: minutesVersion("electronic", "confirmed"),
  })
  expect(resolutionSignatureTargetInvalid2).toBeInstanceOf(ConflictError)
  expect(resolutionSignatureTargetInvalid2).toMatchObject({
    code: "resolution_signature_target_invalid",
  })
  const resolutionSignerNotAttendee = record(signatureOf(meeting, meeting.id, 1), context)
  expect(resolutionSignerNotAttendee).toBeInstanceOf(ConflictError)
  expect(resolutionSignerNotAttendee).toMatchObject({ code: "resolution_signer_not_attendee" })
  const resolutionSignatureMethodMismatch = record(
    signatureOf(meeting, signer, 1, { method: "name_and_seal" }),
    context,
  )
  expect(resolutionSignatureMethodMismatch).toBeInstanceOf(ConflictError)
  expect(resolutionSignatureMethodMismatch).toMatchObject({
    code: "resolution_signature_method_mismatch",
  })
  const resolutionSignatureMethodMismatch2 = record(signatureOf(meeting, signer, 1), {
    ...context,
    minutes: minutesVersion("paper"),
  })
  expect(resolutionSignatureMethodMismatch2).toBeInstanceOf(ConflictError)
  expect(resolutionSignatureMethodMismatch2).toMatchObject({
    code: "resolution_signature_method_mismatch",
  })
  expect(
    record(signatureOf(meeting, signer, 1, { method: "name_and_seal" }), {
      ...context,
      minutes: minutesVersion("paper"),
    }),
  ).toBeInstanceOf(MinutesSignatureEntity)
  const late = signatureOf(meeting, signer, 1)
  const resolutionSignatureVerifiedInFuture = record(
    { ...late, verification: { ...late.verification, verified_at: "2027-07-01T00:00:00+09:00" } },
    context,
  )
  expect(resolutionSignatureVerifiedInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionSignatureVerifiedInFuture).toMatchObject({
    code: "resolution_signature_verified_in_future",
  })
  const resolutionMinutesNotFound = record(signatureOf(meeting, signer, 1), {
    ...context,
    minutes: null,
  })
  expect(resolutionMinutesNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionMinutesNotFound).toMatchObject({ code: "resolution_minutes_not_found" })
})

test("監査役会の議事録には出席した監査役だけが署名し、報告のために出席した人は署名しない", () => {
  const audit = auditBoardMeetingOf()
  const auditVersion = meetingVersionOf(audit)
  const draft = saved(
    changeMinutes(null, minutesOf(audit, { author_attendee_id: null }), {
      meeting: auditVersion,
      resolutions: [],
      signatures: [],
      decidedByHuman: true,
    }),
  )
  const context = {
    minutes: draft,
    meeting: auditVersion,
    now,
  }
  const auditor = audit.attendees.find((attendee) => attendee.kind === "auditor")!
  const reporter = audit.attendees.find((attendee) => attendee.kind === "other")!
  expect(record(signatureOf(audit, auditor.id, 1), context)).toBeInstanceOf(MinutesSignatureEntity)
  const resolutionSignerNotAttendee = record(signatureOf(audit, reporter.id, 1), context)
  expect(resolutionSignerNotAttendee).toBeInstanceOf(ConflictError)
  expect(resolutionSignerNotAttendee).toMatchObject({ code: "resolution_signer_not_attendee" })
})
