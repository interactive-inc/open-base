import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"
import { CommitteeMeetingChangeValue } from "@open-base/core/safety/committee/domain/values/committee-meeting-change.value"

type CommitteeMeetingNotice = {
  informed_on: string
  method: "posting" | "document" | "electronic"
} | null

type Props = Readonly<{
  id: string
  baseRevision: number
  committeeId: string
  heldOn: string
  recordedOn: string
  attendeeEmployeeIds: string[]
  opinionsAndMeasures: string
  importantMatters: string | null
  minutes: { attachment_id: string; sha256: string } | null
  notice: CommitteeMeetingNotice
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 委員会の開催と記録の版。最初の版は解散していない委員会にだけ記録し、出席した人は読んだ委員会の版の委員に限る。訂正では、前の版の出席者は委員が入れ替わった後も残せる。開催の
 * 日と周知の日は会社の今日より後にせず、周知は開催の後。版を記録した日は今日。取り消した記録には版を足さない。
 */
export class CommitteeMeetingEntity {
  readonly id
  readonly baseRevision
  readonly committeeId
  readonly heldOn
  readonly recordedOn
  readonly attendeeEmployeeIds
  readonly opinionsAndMeasures
  readonly importantMatters
  readonly minutes
  readonly notice
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.committeeId = props.committeeId
    this.heldOn = props.heldOn
    this.recordedOn = props.recordedOn
    this.attendeeEmployeeIds = props.attendeeEmployeeIds
    this.opinionsAndMeasures = props.opinionsAndMeasures
    this.importantMatters = props.importantMatters
    this.minutes = props.minutes
    this.notice = props.notice
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: CommitteeMeetingChangeValue | null,
    input: CommitteeMeetingChangeValue,
    context: Readonly<{ today: string; committee: CommitteeChangeValue | null }>,
  ): CommitteeMeetingEntity | ApplicationError {
    const next = new CommitteeMeetingChangeValue(input)

    if (!previous && (next.status !== "recorded" || next.reason !== null)) {
      return new ConflictError("committee_meeting_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("committee_meeting_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("committee_meeting_voided")
    }

    if (previous && previous.committee_id !== next.committee_id) {
      return new ConflictError("committee_meeting_committee_fixed")
    }

    const committee = context.committee

    if (!committee || committee.id !== next.committee_id) {
      return new NotFoundError("committee_not_found")
    }

    if (!previous && committee.status !== "active") {
      return new NotFoundError("committee_not_found")
    }

    const members = new Set(committee.members.map((member) => member.employee_id))
    const kept = new Set(previous?.attendee_employee_ids ?? [])

    if (
      next.attendee_employee_ids.some((employee) => !members.has(employee) && !kept.has(employee))
    ) {
      return new ConflictError("committee_attendee_not_member")
    }

    if (next.recorded_on !== context.today) {
      return new ConflictError("committee_meeting_date_invalid")
    }

    if (next.held_on > context.today || (next.notice && next.notice.informed_on > context.today)) {
      return new ConflictError("committee_meeting_in_future")
    }

    if (next.notice && next.notice.informed_on < next.held_on) {
      return new ConflictError("committee_meeting_date_invalid")
    }

    return new CommitteeMeetingEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      committeeId: next.committee_id,
      heldOn: next.held_on,
      recordedOn: next.recorded_on,
      attendeeEmployeeIds: next.attendee_employee_ids,
      opinionsAndMeasures: next.opinions_and_measures,
      importantMatters: next.important_matters,
      minutes: next.minutes,
      notice: next.notice,
      status: next.status,
      reason: next.reason,
    })
  }
}
