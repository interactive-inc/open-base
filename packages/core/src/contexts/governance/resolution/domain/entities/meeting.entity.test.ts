import { expect, test } from "vitest"
import { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import {
  frozenOf,
  meetingOf,
  meetingVersionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

test("会議の版は固定した版を持ち、会議体を変えず、取りやめた会議と開催した会議を戻さない", () => {
  const first = meetingOf({ status: "scheduled", closed_at: null })
  const created = MeetingEntity.change(null, first, { today, frozen: frozenOf(first) })
  expect(created).toBeInstanceOf(MeetingEntity)
  if (typeof created === "string") return
  expect(created.snapshot.frozen.officers.map((officer) => officer.attendee_id)).toEqual(
    first.attendees.map((attendee) => attendee.id),
  )
  const previous = meetingVersionOf(first)
  const next = { ...first, expected_revision: 1 }
  const context = { today, frozen: frozenOf(first) }
  expect(MeetingEntity.change(previous, { ...next, body: "shareholders" }, context)).toBe(
    "resolution_meeting_body_fixed",
  )
  expect(MeetingEntity.change(previous, first, context)).toBe(
    "resolution_meeting_revision_conflict",
  )
  const cancelled = meetingVersionOf({ ...first, status: "cancelled" })
  expect(MeetingEntity.change(cancelled, next, context)).toBe("resolution_meeting_closed")
  const held = meetingVersionOf({ ...first, status: "held", closed_at: "11:00" })
  expect(MeetingEntity.change(held, next, context)).toBe("resolution_meeting_status_invalid")
})

test("開催した会議は今日より後の日にせず、固定した版が出席者と合わなければ例外にする", () => {
  const future = meetingOf({ held_on: "2027-07-01" })
  expect(MeetingEntity.change(null, future, { today, frozen: frozenOf(future) })).toBe(
    "resolution_meeting_held_in_future",
  )
  const meeting = meetingOf()
  expect(() =>
    MeetingEntity.change(null, meeting, { today, frozen: { officers: [], shareholders: [] } }),
  ).toThrow()
})

test("場所かオンラインの方法、出席者の中の議長、株主だけの代理人を求める", () => {
  const meeting = meetingOf()
  expect(() =>
    MeetingEntity.change(
      null,
      { ...meeting, place: null, online_method: null },
      {
        today,
        frozen: frozenOf(meeting),
      },
    ),
  ).toThrow()
  expect(() =>
    MeetingEntity.change(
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
  expect(() => MeetingEntity.change(null, proxy, { today, frozen: frozenOf(proxy) })).toThrow()
})
