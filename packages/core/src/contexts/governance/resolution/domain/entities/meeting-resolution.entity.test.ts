import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { MeetingResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import {
  meetingOf,
  meetingVersionOf,
  resolutionOf,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

const context = (meeting: ReturnType<typeof meetingOf>) => ({
  meeting: meetingVersionOf(meeting, 2),
  minutesConfirmed: false,
  decidedByHuman: true,
})

test("開催した会議の議題に結果を記録し、記録したときの会議の版を固定する", () => {
  const meeting = meetingOf()
  const adopted = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 0, { votes: { for: 2, against: 0, abstained: 0 } }),
    context(meeting),
  )
  expect(adopted).toBeInstanceOf(MeetingResolutionEntity)
  if (adopted instanceof ApplicationError) {
    return
  }
  expect(adopted.meetingRevision).toBe(2)
  expect(
    MeetingResolutionEntity.change(null, resolutionOf(meeting, 1), context(meeting)),
  ).toBeInstanceOf(MeetingResolutionEntity)
})

test("結果の種類、会議の状態、議題、特別の利害関係、議事録の確定、人の本人を確かめる", () => {
  const meeting = meetingOf()
  const director = meeting.attendees[0]!.id
  const auditor = meeting.attendees[2]!.id
  const resolutionResultKindMismatch = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 0, { result: "reported" }),
    context(meeting),
  )
  expect(resolutionResultKindMismatch).toBeInstanceOf(ConflictError)
  expect(resolutionResultKindMismatch).toMatchObject({ code: "resolution_result_kind_mismatch" })
  const resolutionResultKindMismatch2 = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 1, { result: "adopted" }),
    context(meeting),
  )
  expect(resolutionResultKindMismatch2).toBeInstanceOf(ConflictError)
  expect(resolutionResultKindMismatch2).toMatchObject({ code: "resolution_result_kind_mismatch" })
  const resolutionMeetingNotHeld = MeetingResolutionEntity.change(null, resolutionOf(meeting, 0), {
    ...context(meeting),
    meeting: meetingVersionOf({ ...meeting, status: "scheduled", closed_at: null }),
  })
  expect(resolutionMeetingNotHeld).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingNotHeld).toMatchObject({ code: "resolution_meeting_not_held" })
  const resolutionMeetingNotFound = MeetingResolutionEntity.change(null, resolutionOf(meeting, 0), {
    ...context(meeting),
    meeting: null,
  })
  expect(resolutionMeetingNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionMeetingNotFound).toMatchObject({ code: "resolution_meeting_not_found" })
  const resolutionAgendaItemNotFound = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 0, { agenda_item_id: meeting.id }),
    context(meeting),
  )
  expect(resolutionAgendaItemNotFound).toBeInstanceOf(NotFoundError)
  expect(resolutionAgendaItemNotFound).toMatchObject({ code: "resolution_agenda_item_not_found" })
  const resolutionSpecialInterestInvalid = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 0, { special_interest_attendee_ids: [auditor] }),
    context(meeting),
  )
  expect(resolutionSpecialInterestInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionSpecialInterestInvalid).toMatchObject({
    code: "resolution_special_interest_invalid",
  })
  expect(
    MeetingResolutionEntity.change(
      null,
      resolutionOf(meeting, 0, { special_interest_attendee_ids: [director] }),
      context(meeting),
    ),
  ).toBeInstanceOf(MeetingResolutionEntity)
  const shareholders = meetingOf({ body: "shareholders" })
  const resolutionSpecialInterestInvalid2 = MeetingResolutionEntity.change(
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
  const resolutionMinutesConfirmed = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 0),
    {
      ...context(meeting),
      minutesConfirmed: true,
    },
  )
  expect(resolutionMinutesConfirmed).toBeInstanceOf(ConflictError)
  expect(resolutionMinutesConfirmed).toMatchObject({ code: "resolution_minutes_confirmed" })
  const resolutionHumanDecisionRequired = MeetingResolutionEntity.change(
    null,
    resolutionOf(meeting, 0),
    {
      ...context(meeting),
      decidedByHuman: false,
    },
  )
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
  expect(() =>
    MeetingResolutionEntity.change(
      null,
      resolutionOf(meeting, 1, { votes: { for: 1, against: 0, abstained: 0 } }),
      context(meeting),
    ),
  ).toThrow()
})

test("版の競合と会議を変える版を拒む", () => {
  const meeting = meetingOf()
  const first = MeetingResolutionEntity.change(null, resolutionOf(meeting, 0), context(meeting))
  if (first instanceof ApplicationError) {
    throw first
  }
  const previous = {
    revision: 1,
    snapshot: {
      meeting_revision: first.meetingRevision,
      agenda_item_id: first.agendaItemId,
      meeting_id: first.meetingId,
      expected_revision: first.baseRevision,
      result: first.result,
      votes: first.votes,
      special_interest_attendee_ids: first.specialInterestAttendeeIds,
      summary: first.summary,
      reason: first.reason,
    },
  }
  const resolutionItemRevisionConflict = MeetingResolutionEntity.change(
    previous,
    resolutionOf(meeting, 0),
    context(meeting),
  )
  expect(resolutionItemRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionItemRevisionConflict).toMatchObject({
    code: "resolution_item_revision_conflict",
  })
  const other = meetingOf()
  const resolutionItemMeetingFixed = MeetingResolutionEntity.change(
    previous,
    resolutionOf(meeting, 0, { expected_revision: 1, meeting_id: other.id }),
    context(meeting),
  )
  expect(resolutionItemMeetingFixed).toBeInstanceOf(ConflictError)
  expect(resolutionItemMeetingFixed).toMatchObject({ code: "resolution_item_meeting_fixed" })
})
