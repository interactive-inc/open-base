import { expect, test } from "vitest"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import {
  chair,
  committeeOf,
  meetingOf,
  physician,
  today,
} from "@open-base/core/safety/committee/domain/committee.test-support"
import { committeeMeetingRetainUntil } from "@open-base/core/safety/committee/domain/catalogs/committee-retention-rule.catalog"

const context = { today, committee: committeeOf() }

test("開催の記録は解散していない委員会の委員だけを出席者にする", () => {
  expect(CommitteeMeetingEntity.change(null, meetingOf(), context)).toBeInstanceOf(
    CommitteeMeetingEntity,
  )
  expect(
    CommitteeMeetingEntity.change(
      null,
      meetingOf({ attendee_employee_ids: [chair, crypto.randomUUID()] }),
      context,
    ),
  ).toBe("committee_attendee_not_member")
  expect(
    CommitteeMeetingEntity.change(null, meetingOf(), {
      today,
      committee: committeeOf({ status: "dissolved", reason: "x" }),
    }),
  ).toBe("committee_not_found")
  expect(CommitteeMeetingEntity.change(null, meetingOf(), { today, committee: null })).toBe(
    "committee_not_found",
  )
})

test("訂正では委員が入れ替わった後も前の版の出席者を残せる", () => {
  const replaced = committeeOf({
    expected_revision: 1,
    members: [{ employee_id: chair, seat: "chair", recommended: false }],
    reason: "Physician replaced.",
  })
  expect(
    CommitteeMeetingEntity.change(
      meetingOf(),
      meetingOf({ expected_revision: 1, reason: "Typo fixed." }),
      { today, committee: replaced },
    ),
  ).toBeInstanceOf(CommitteeMeetingEntity)
  expect(physician).not.toBe(chair)
})

test("開催と周知は今日より後にせず、周知は開催の後", () => {
  expect(
    CommitteeMeetingEntity.change(
      null,
      meetingOf({ held_on: "2027-04-11", notice: null }),
      context,
    ),
  ).toBe("committee_meeting_in_future")
  expect(
    CommitteeMeetingEntity.change(
      null,
      meetingOf({ notice: { informed_on: "2027-04-07", method: "document" } }),
      context,
    ),
  ).toBe("committee_meeting_date_invalid")
})

test("取り消した記録には版を足さず、委員会は変えない", () => {
  const voided = meetingOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(CommitteeMeetingEntity.change(meetingOf(), voided, context)).toBeInstanceOf(
    CommitteeMeetingEntity,
  )
  expect(
    CommitteeMeetingEntity.change(
      voided,
      meetingOf({ expected_revision: 2, reason: "x" }),
      context,
    ),
  ).toBe("committee_meeting_voided")
  expect(
    CommitteeMeetingEntity.change(
      meetingOf(),
      meetingOf({ expected_revision: 1, committee_id: crypto.randomUUID(), reason: "x" }),
      context,
    ),
  ).toBe("committee_meeting_committee_fixed")
})

test("議事の記録は最後の版を記録した日から3年残す", () => {
  expect(committeeMeetingRetainUntil("2027-04-10")).toBe("2030-04-10")
})
