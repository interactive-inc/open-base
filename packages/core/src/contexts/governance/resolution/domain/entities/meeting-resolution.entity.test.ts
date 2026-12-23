import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { MeetingResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import {
  meetingOf,
  meetingVersionOf,
  resolutionOf,
  saved,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

/** 前の版に、送られた結果の版を足す。 */
function change(
  previous: MeetingResolutionEntity | null,
  next: ConstructorParameters<typeof MeetingResolutionValue>[0],
  facts: Parameters<typeof MeetingResolutionEntity.open>[1],
) {
  const command = new MeetingResolutionValue(next)
  return previous ? previous.change(command, facts) : MeetingResolutionEntity.open(command, facts)
}

const context = (meeting: ReturnType<typeof meetingOf>) => ({
  meeting: meetingVersionOf(meeting, 2),
  minutesConfirmed: false,
  decidedByHuman: true,
})

test("開催した会議の議題に結果を記録し、記録したときの会議の版を固定する", () => {
  const meeting = meetingOf()
  const adopted = saved(
    change(
      null,
      resolutionOf(meeting, 0, { votes: { for: 2, against: 0, abstained: 0 } }),
      context(meeting),
    ),
  )
  expect(adopted).toBeInstanceOf(MeetingResolutionEntity)
  expect(adopted.meetingRevision).toBe(2)
  expect(change(null, resolutionOf(meeting, 1), context(meeting))).toBeInstanceOf(
    MeetingResolutionEntity,
  )
})

test("結果の種類、会議の状態、議題、特別の利害関係、議事録の確定、人の本人を確かめる", () => {
  const meeting = meetingOf()
  const director = meeting.attendees[0]!.id
  const auditor = meeting.attendees[2]!.id
  const resolutionResultKindMismatch = change(
    null,
    resolutionOf(meeting, 0, { result: "reported" }),
    context(meeting),
  )
  expect(resolutionResultKindMismatch).toBeInstanceOf(ConflictError)
  expect(resolutionResultKindMismatch).toMatchObject({ code: "resolution_result_kind_mismatch" })
  const resolutionResultKindMismatch2 = change(
    null,
    resolutionOf(meeting, 1, { result: "adopted" }),
    context(meeting),
  )
  expect(resolutionResultKindMismatch2).toBeInstanceOf(ConflictError)
  expect(resolutionResultKindMismatch2).toMatchObject({ code: "resolution_result_kind_mismatch" })
  const resolutionMeetingNotHeld = change(null, resolutionOf(meeting, 0), {
    ...context(meeting),
    meeting: meetingVersionOf({ ...meeting, status: "scheduled", closed_at: null }),
  })
  expect(resolutionMeetingNotHeld).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingNotHeld).toMatchObject({ code: "resolution_meeting_not_held" })
  const resolutionMeetingNotFound = change(null, resolutionOf(meeting, 0), {
    ...context(meeting),
    meeting: null,
  })
  expect(resolutionMeetingNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionMeetingNotFound).toMatchObject({ code: "resolution_meeting_not_found" })
  const resolutionAgendaItemNotFound = change(
    null,
    resolutionOf(meeting, 0, { agenda_item_id: meeting.id }),
    context(meeting),
  )
  expect(resolutionAgendaItemNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionAgendaItemNotFound).toMatchObject({ code: "resolution_agenda_item_not_found" })
  const resolutionSpecialInterestInvalid = change(
    null,
    resolutionOf(meeting, 0, { special_interest_attendee_ids: [auditor] }),
    context(meeting),
  )
  expect(resolutionSpecialInterestInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionSpecialInterestInvalid).toMatchObject({
    code: "resolution_special_interest_invalid",
  })
  expect(
    change(
      null,
      resolutionOf(meeting, 0, { special_interest_attendee_ids: [director] }),
      context(meeting),
    ),
  ).toBeInstanceOf(MeetingResolutionEntity)
  const shareholders = meetingOf({ body: "shareholders" })
  const resolutionSpecialInterestInvalid2 = change(
    null,
    resolutionOf(shareholders, 0, {
      special_interest_attendee_ids: [shareholders.attendees[0]!.id],
    }),
    context(shareholders),
  )
  expect(resolutionSpecialInterestInvalid2).toBeInstanceOf(ConflictError)
  expect(resolutionSpecialInterestInvalid2).toMatchObject({
    code: "resolution_special_interest_invalid",
  })
  const resolutionMinutesConfirmed = change(null, resolutionOf(meeting, 0), {
    ...context(meeting),
    minutesConfirmed: true,
  })
  expect(resolutionMinutesConfirmed).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesConfirmed).toMatchObject({ code: "resolution_minutes_confirmed" })
  const resolutionHumanDecisionRequired = change(null, resolutionOf(meeting, 0), {
    ...context(meeting),
    decidedByHuman: false,
  })
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
  expect(() =>
    change(
      null,
      resolutionOf(meeting, 1, { votes: { for: 1, against: 0, abstained: 0 } }),
      context(meeting),
    ),
  ).toThrow()
})

test("版の競合と会議を変える版を拒む", () => {
  const meeting = meetingOf()
  const first = saved(change(null, resolutionOf(meeting, 0), context(meeting)))
  const resolutionItemRevisionConflict = change(first, resolutionOf(meeting, 0), context(meeting))
  expect(resolutionItemRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionItemRevisionConflict).toMatchObject({
    code: "resolution_item_revision_conflict",
  })
  const other = meetingOf()
  const resolutionItemMeetingFixed = change(
    first,
    resolutionOf(meeting, 0, { expected_revision: 1, meeting_id: other.id }),
    context(meeting),
  )
  expect(resolutionItemMeetingFixed).toBeInstanceOf(ConflictError)
  expect(resolutionItemMeetingFixed).toMatchObject({ code: "resolution_item_meeting_fixed" })
})
