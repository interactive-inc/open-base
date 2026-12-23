import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import {
  auditBoardMeetingOf,
  changeMeeting,
  frozenOf,
  frozenOfficerOf,
  meetingOf,
  meetingVersionOf,
  nextId,
  saved,
  today,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

test("会議の版は固定した版を持ち、会議体を変えず、取りやめた会議と開催した会議を戻さない", () => {
  const first = meetingOf({ status: "scheduled", closed_at: null })
  const created = saved(changeMeeting(null, first, { today, frozen: frozenOf(first) }))
  expect(created).toBeInstanceOf(MeetingEntity)
  expect(created.frozen.officers.map((officer) => officer.attendee_id)).toEqual(
    first.attendees.map((attendee) => attendee.id),
  )
  const previous = meetingVersionOf(first)
  const next = { ...first, expected_revision: 1 }
  const context = { today, frozen: frozenOf(first) }
  const resolutionMeetingBodyFixed = changeMeeting(
    previous,
    { ...next, body: "shareholders" },
    context,
  )
  expect(resolutionMeetingBodyFixed).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingBodyFixed).toMatchObject({ code: "resolution_meeting_body_fixed" })
  const resolutionMeetingRevisionConflict = changeMeeting(previous, first, context)
  expect(resolutionMeetingRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingRevisionConflict).toMatchObject({
    code: "resolution_meeting_revision_conflict",
  })
  const cancelled = meetingVersionOf({ ...first, status: "cancelled" })
  const resolutionMeetingClosed = changeMeeting(cancelled, next, context)
  expect(resolutionMeetingClosed).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingClosed).toMatchObject({ code: "resolution_meeting_closed" })
  const held = meetingVersionOf({ ...first, status: "held", closed_at: "11:00" })
  const resolutionMeetingStatusInvalid = changeMeeting(held, next, context)
  expect(resolutionMeetingStatusInvalid).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingStatusInvalid).toMatchObject({
    code: "resolution_meeting_status_invalid",
  })
})

test("開催した会議は今日より後の日にせず、固定した版が出席者と合わなければ例外にする", () => {
  const future = meetingOf({ held_on: "2027-07-01" })
  const resolutionMeetingHeldInFuture = changeMeeting(null, future, {
    today,
    frozen: frozenOf(future),
  })
  expect(resolutionMeetingHeldInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingHeldInFuture).toMatchObject({ code: "resolution_meeting_held_in_future" })
  const meeting = meetingOf()
  expect(() =>
    changeMeeting(null, meeting, { today, frozen: { officers: [], shareholders: [] } }),
  ).toThrow()
})

test("場所かオンラインの方法、出席者の中の議長、株主だけの代理人を求める", () => {
  const meeting = meetingOf()
  expect(() =>
    changeMeeting(
      null,
      { ...meeting, place: null, online_method: null },
      {
        today,
        frozen: frozenOf(meeting),
      },
    ),
  ).toThrow()
  expect(() =>
    changeMeeting(
      null,
      { ...meeting, chair_attendee_id: nextId() },
      {
        today,
        frozen: frozenOf(meeting),
      },
    ),
  ).toThrow()
  const proxy = meetingOf({
    body: "shareholders",
    attendees: [
      {
        id: nextId(),
        kind: "shareholder",
        shareholder_id: nextId(),
        method: "proxy",
        proxy_name: null,
      },
    ],
  })
  expect(() => changeMeeting(null, proxy, { today, frozen: frozenOf(proxy) })).toThrow()
})

test("従業員でない社外取締役と社外監査役、法人の会計参与を任期で出席させ、区分と社外の旨を固定する", () => {
  const meeting = meetingOf({
    attendees: [
      { id: nextId(), kind: "director", officer_id: "officer-outside", method: "online" },
      { id: nextId(), kind: "auditor", officer_id: "officer-auditor", method: "in_person" },
      {
        id: nextId(),
        kind: "accounting_advisor",
        officer_id: "officer-advisor",
        member_name: "Example Member",
        method: "in_person",
      },
    ],
  })
  const [director, auditor, advisor] = meeting.attendees
  const frozen = {
    officers: [
      { ...frozenOfficerOf(director!.id, "officer-outside", "director"), outside: true },
      { ...frozenOfficerOf(auditor!.id, "officer-auditor", "auditor"), outside: true },
      {
        ...frozenOfficerOf(advisor!.id, "officer-advisor", "accounting_advisor"),
        holder_type: "corporation" as const,
        person_id: null,
      },
    ],
    shareholders: [],
  }
  const recorded = saved(changeMeeting(null, meeting, { today, frozen }))
  expect(recorded).toBeInstanceOf(MeetingEntity)
  expect(recorded.frozen.officers.map((officer) => [officer.kind, officer.outside])).toEqual([
    ["director", true],
    ["auditor", true],
    ["accounting_advisor", false],
  ])
  expect(recorded.frozen.officers.every((officer) => officer.employee_id === null)).toBe(true)
})

test("再任の日に前の任期と後の任期で同じ人を出席させると、二度数えずに拒む", () => {
  const meeting = meetingOf({
    attendees: [
      { id: nextId(), kind: "director", officer_id: "officer-ending", method: "in_person" },
      { id: nextId(), kind: "director", officer_id: "officer-starting", method: "in_person" },
    ],
  })
  const holders = { "officer-ending": "person-same", "officer-starting": "person-same" }
  const resolutionOfficerHolderDuplicate = changeMeeting(null, meeting, {
    today,
    frozen: frozenOf(meeting, 1, holders),
  })
  expect(resolutionOfficerHolderDuplicate).toBeInstanceOf(ConflictError)
  expect(resolutionOfficerHolderDuplicate).toMatchObject({
    code: "resolution_officer_holder_duplicate",
  })
})

test("任期の区分が出席者の区分と違う固定は合成側の誤りとして例外にする", () => {
  const meeting = meetingOf()
  const frozen = frozenOf(meeting)
  const wrong = {
    ...frozen,
    officers: frozen.officers.map((officer) => ({ ...officer, kind: "auditor" as const })),
  }
  expect(() => changeMeeting(null, meeting, { today, frozen: wrong })).toThrow()
})

test("監査役会の出席者として任期を指すのは監査役だけで、報告に出席した人は台帳の外の出席者として残す", () => {
  const meeting = auditBoardMeetingOf()
  const created = saved(changeMeeting(null, meeting, { today, frozen: frozenOf(meeting) }))
  expect(created).toBeInstanceOf(MeetingEntity)
  expect(created.frozen.officers.map((officer) => officer.kind)).toEqual([
    "auditor",
    "auditor",
    "auditor",
  ])
  for (const attendee of [
    { id: nextId(), kind: "director", officer_id: "officer-21", method: "in_person" },
    {
      id: nextId(),
      kind: "accounting_advisor",
      officer_id: "officer-22",
      member_name: null,
      method: "in_person",
    },
    {
      id: nextId(),
      kind: "shareholder",
      shareholder_id: nextId(),
      method: "in_person",
      proxy_name: null,
    },
  ] as const) {
    const invalid = auditBoardMeetingOf({ attendees: [...meeting.attendees, attendee] })
    expect(() => changeMeeting(null, invalid, { today, frozen: frozenOf(invalid) })).toThrow()
  }
  const previous = meetingVersionOf(meeting)
  const resolutionMeetingBodyFixed = changeMeeting(
    previous,
    { ...meeting, expected_revision: 1, body: "board" },
    { today, frozen: frozenOf(meeting) },
  )
  expect(resolutionMeetingBodyFixed).toBeInstanceOf(ConflictError)
  expect(resolutionMeetingBodyFixed).toMatchObject({ code: "resolution_meeting_body_fixed" })
})

test("株主総会は本店に10年と支店の写しに5年、取締役会は本店に10年を示す", () => {
  expect(meetingVersionOf(meetingOf({ body: "shareholders" })).retention).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2037-06-25" },
    { document: "minutes_copy", place: "branch", years: 5, keep_until: "2032-06-25" },
  ])
  expect(meetingVersionOf(meetingOf()).retention).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2037-06-25" },
  ])
})

test("監査役会の議事録は会日から10年本店に備え置く", () => {
  expect(meetingVersionOf(auditBoardMeetingOf()).retention).toEqual([
    { document: "minutes", place: "head_office", years: 10, keep_until: "2037-06-25" },
  ])
})

test("開催していない会議は、議事録を備え置く期間を持たない", () => {
  const scheduled = meetingVersionOf(meetingOf({ status: "scheduled", closed_at: null }))
  expect(scheduled.retention).toEqual([])
})
