import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import {
  chair,
  savedCommitteeOf,
  savedMeetingOf,
  meetingOf,
  physician,
  today,
} from "@open-base/core/safety/committee/test/committee.test-support"
import { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeCommitteeMeeting(
  previous: CommitteeMeetingChangeValue | null,
  input: CommitteeMeetingChangeValue,
  context: Parameters<typeof CommitteeMeetingEntity.open>[1],
) {
  const command = new CommitteeMeetingChangeValue(input)

  return previous
    ? CommitteeMeetingEntity.from(new CommitteeMeetingChangeValue(previous)).change(
        command,
        context,
      )
    : CommitteeMeetingEntity.open(command, context)
}

const context = { today, committee: savedCommitteeOf() }

test("開催の記録は解散していない委員会の委員だけを出席者にする", () => {
  expect(changeCommitteeMeeting(null, meetingOf(), context)).toBeInstanceOf(CommitteeMeetingEntity)
  expect(
    changeCommitteeMeeting(
      null,
      meetingOf({ attendee_employee_ids: [chair, crypto.randomUUID()] }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "committee_attendee_not_member" })
  expect(
    changeCommitteeMeeting(null, meetingOf(), {
      today,
      committee: savedCommitteeOf({ status: "dissolved", reason: "x" }),
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "committee_not_found" })
  expect(changeCommitteeMeeting(null, meetingOf(), { today, committee: null })).toMatchObject({
    constructor: NotFoundError,
    code: "committee_not_found",
  })
})

test("訂正では委員が入れ替わった後も前の版の出席者を残せる", () => {
  const replaced = savedCommitteeOf({
    expected_revision: 1,
    members: [{ employee_id: chair, seat: "chair", recommended: false }],
    reason: "Physician replaced.",
  })
  expect(
    changeCommitteeMeeting(
      meetingOf(),
      meetingOf({ expected_revision: 1, reason: "Typo fixed." }),
      { today, committee: replaced },
    ),
  ).toBeInstanceOf(CommitteeMeetingEntity)
  expect(physician).not.toBe(chair)
})

test("開催と周知は今日より後にせず、周知は開催の後", () => {
  expect(
    changeCommitteeMeeting(null, meetingOf({ held_on: "2027-04-11", notice: null }), context),
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_in_future" })
  expect(
    changeCommitteeMeeting(
      null,
      meetingOf({ notice: { informed_on: "2027-04-07", method: "document" } }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_date_invalid" })
})

test("取り消した記録には版を足さず、委員会は変えない", () => {
  const voided = meetingOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(changeCommitteeMeeting(meetingOf(), voided, context)).toBeInstanceOf(
    CommitteeMeetingEntity,
  )
  expect(
    changeCommitteeMeeting(voided, meetingOf({ expected_revision: 2, reason: "x" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_voided" })
  expect(
    changeCommitteeMeeting(
      meetingOf(),
      meetingOf({ expected_revision: 1, committee_id: crypto.randomUUID(), reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "committee_meeting_committee_fixed" })
})

test("議事の記録は最後の版を記録した日から3年残す", () => {
  expect(savedMeetingOf({ recorded_on: "2027-04-10" }).retainUntil).toBe("2030-04-10")
})

test("うるう日に記録した議事は保存最終年の3月1日まで残す", () => {
  expect(savedMeetingOf({ recorded_on: "2028-02-29" }).retainUntil).toBe("2031-03-01")
})
