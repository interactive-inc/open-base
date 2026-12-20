import {
  committeeMeetingSchema,
  type Committee,
  type CommitteeMeeting,
} from "@open-base/core/safety/committee/domain/committee-command"

export type CommitteeMeetingFailure =
  | "committee_meeting_first_revision_invalid"
  | "committee_meeting_reason_required"
  | "committee_meeting_voided"
  | "committee_meeting_committee_fixed"
  | "committee_not_found"
  | "committee_attendee_not_member"
  | "committee_meeting_in_future"
  | "committee_meeting_date_invalid"

/**
 * 委員会の開催と記録の版。最初の版は解散していない委員会にだけ記録し、出席した人は読んだ委員会の版の委員に限る。訂正では、前の版の出席者は委員が入れ替わった後も残せる。開催の
 * 日と周知の日は会社の今日より後にせず、周知は開催の後。版を記録した日は今日。取り消した記録には版を足さない。
 */
export class CommitteeMeetingEntity {
  private constructor(readonly snapshot: Readonly<CommitteeMeeting>) {
    Object.freeze(this)
  }

  static change(
    previous: CommitteeMeeting | null,
    input: CommitteeMeeting,
    context: Readonly<{ today: string; committee: Committee | null }>,
  ): CommitteeMeetingEntity | CommitteeMeetingFailure {
    const next = Object.freeze(committeeMeetingSchema.parse(input))
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "committee_meeting_first_revision_invalid"
    if (previous && next.reason === null) return "committee_meeting_reason_required"
    if (previous?.status === "voided") return "committee_meeting_voided"
    if (previous && previous.committee_id !== next.committee_id)
      return "committee_meeting_committee_fixed"
    const committee = context.committee
    if (!committee || committee.id !== next.committee_id) return "committee_not_found"
    if (!previous && committee.status !== "active") return "committee_not_found"
    const members = new Set(committee.members.map((member) => member.employee_id))
    const kept = new Set(previous?.attendee_employee_ids ?? [])
    if (
      next.attendee_employee_ids.some((employee) => !members.has(employee) && !kept.has(employee))
    )
      return "committee_attendee_not_member"
    if (next.recorded_on !== context.today) return "committee_meeting_date_invalid"
    if (next.held_on > context.today || (next.notice && next.notice.informed_on > context.today))
      return "committee_meeting_in_future"
    if (next.notice && next.notice.informed_on < next.held_on)
      return "committee_meeting_date_invalid"
    return new CommitteeMeetingEntity(next)
  }
}
