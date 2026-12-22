import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import {
  chair,
  committeeOf,
  meetingOf,
  physician,
  today,
} from "@open-base/core/safety/committee/test/committee.test-support"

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
  ).toMatchObject({ constructor: ConflictError, code: "committee_attendee_not_member" })
  expect(
    CommitteeMeetingEntity.change(null, meetingOf(), {
      today,
      committee: committeeOf({ status: "dissolved", reason: "x" }),
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "committee_not_found" })
  expect(
    CommitteeMeetingEntity.change(null, meetingOf(), { today, committee: null }),
  ).toMatchObject({ constructor: NotFoundError, code: "committee_not_found" })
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
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_in_future" })
  expect(
    CommitteeMeetingEntity.change(
      null,
      meetingOf({ notice: { informed_on: "2027-04-07", method: "document" } }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_date_invalid" })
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
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_voided" })
  expect(
    CommitteeMeetingEntity.change(
      meetingOf(),
      meetingOf({ expected_revision: 1, committee_id: crypto.randomUUID(), reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_committee_fixed" })
})
