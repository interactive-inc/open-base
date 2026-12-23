import { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"
import { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"

export const today = "2027-04-10"
export const chair = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1"
export const physician = "a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2"
export const committeeId = "a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3"

export function committeeOf(
  patch: Partial<CommitteeChangeValue> = {},
): Readonly<CommitteeChangeValue> {
  return {
    id: committeeId,
    expected_revision: 0,
    kind: "health",
    name: "Invented health committee",
    workplace: "Invented workplace",
    members: [
      { employee_id: chair, seat: "chair", recommended: false },
      { employee_id: physician, seat: "occupational_physician", recommended: false },
    ],
    status: "active",
    reason: null,
    ...patch,
  }
}

export function meetingOf(
  patch: Partial<CommitteeMeetingChangeValue> = {},
): Readonly<CommitteeMeetingChangeValue> {
  return {
    id: "a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a4a4",
    expected_revision: 0,
    committee_id: committeeId,
    held_on: "2027-04-08",
    recorded_on: today,
    attendee_employee_ids: [chair, physician],
    opinions_and_measures: "Invented opinion and the measure taken.",
    important_matters: null,
    minutes: null,
    notice: { informed_on: "2027-04-09", method: "posting" },
    status: "recorded",
    reason: null,
    ...patch,
  }
}

/** 保存して読み戻した版。 */
export const savedCommitteeOf = (patch: Partial<CommitteeChangeValue> = {}) =>
  CommitteeEntity.from(new CommitteeChangeValue(committeeOf(patch)))

/** 保存して読み戻した版。 */
export const savedMeetingOf = (patch: Partial<CommitteeMeetingChangeValue> = {}) =>
  CommitteeMeetingEntity.from(new CommitteeMeetingChangeValue(meetingOf(patch)))
