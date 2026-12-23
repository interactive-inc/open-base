import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"
import {
  storedMeetingResolutionRules,
  type StoredMeetingResolutionCommand,
} from "@open-base/core/governance/resolution/lib/stored-meeting-resolution-rules"
import { omitKeys } from "@open-base/core/lib/utils"
import type { MeetingVersion } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"

/** 記録した決議の版。 */
export type MeetingResolutionVersion = Readonly<{
  revision: number
  snapshot: StoredMeetingResolutionCommand
}>

/** 決議を記録するときに読む、会議の最新の版、議事録が確定しているか、要求の主体。 */
type MeetingResolutionContext = Readonly<{
  meeting: MeetingVersion | null
  /** 議事録の最新の版が確定しているか。確定している間は決議の版を足さない。 */
  minutesConfirmed: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
}>

type Props = Readonly<{
  meetingRevision: number
  agendaItemId: string
  meetingId: string
  baseRevision: number
  result: "adopted" | "rejected" | "withdrawn" | "reported"
  votes: { for: number; against: number; abstained: number } | null
  specialInterestAttendeeIds: string[]
  summary: string | null
  reason: string
}>

/**
 * 議題ごとの決議の結果の版。開催した会議の最新の版にある議題だけに記録し、決議を求める議案には可決、否決、取り下げ、
 * 報告の事項には報告を記録する。特別の利害関係を持つ人は、取締役会に出席した取締役に限る。議事録が確定している間は版を
 * 足さず、訂正は議事録の訂正の下書きを始めてから行う。記録は人の本人に限る。決議が有効かは判定しない。
 */
export class MeetingResolutionEntity {
  readonly meetingRevision
  readonly agendaItemId
  readonly meetingId
  readonly baseRevision
  readonly result
  readonly votes
  readonly specialInterestAttendeeIds
  readonly summary
  readonly reason

  private constructor(props: Props) {
    this.meetingRevision = props.meetingRevision
    this.agendaItemId = props.agendaItemId
    this.meetingId = props.meetingId
    this.baseRevision = props.baseRevision
    this.result = props.result
    this.votes = props.votes
    this.specialInterestAttendeeIds = props.specialInterestAttendeeIds
    this.summary = props.summary
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 保存した版から、受け取った内容だけを取り出す。 */
  static commandOf(stored: StoredMeetingResolutionCommand): MeetingResolutionValue {
    const command = omitKeys(stored, ["meeting_revision"])

    return command
  }

  static change(
    previous: MeetingResolutionVersion | null,
    input: MeetingResolutionValue,
    context: MeetingResolutionContext,
  ): MeetingResolutionEntity | ApplicationError {
    const command = new MeetingResolutionValue(input)

    if ((previous?.revision ?? 0) !== command.expected_revision) {
      return new ConflictError("resolution_item_revision_conflict")
    }

    if (previous && previous.snapshot.meeting_id !== command.meeting_id) {
      return new ConflictError("resolution_item_meeting_fixed")
    }

    if (!context.meeting) {
      return new NotFoundError("resolution_meeting_not_found")
    }

    if (context.meeting.snapshot.status !== "held") {
      return new ConflictError("resolution_meeting_not_held")
    }

    const item = context.meeting.snapshot.agenda.find(
      (agenda) => agenda.id === command.agenda_item_id,
    )

    if (!item) {
      return new NotFoundError("resolution_agenda_item_not_found")
    }

    if ((item.kind === "report") !== (command.result === "reported")) {
      return new ConflictError("resolution_result_kind_mismatch")
    }

    const directors = new Set(
      context.meeting.snapshot.attendees
        .filter((attendee) => attendee.kind === "director")
        .map((attendee) => attendee.id),
    )

    if (
      command.special_interest_attendee_ids.length > 0 &&
      (context.meeting.snapshot.body !== "board" ||
        command.special_interest_attendee_ids.some((attendeeId) => !directors.has(attendeeId)))
    ) {
      return new ConflictError("resolution_special_interest_invalid")
    }

    if (context.minutesConfirmed) {
      return new ConflictError("resolution_minutes_confirmed")
    }

    if (!context.decidedByHuman) {
      return new ForbiddenError("resolution_human_decision_required")
    }

    const fields = storedMeetingResolutionRules.schema.parse({
      agenda_item_id: command.agenda_item_id,
      meeting_id: command.meeting_id,
      expected_revision: command.expected_revision,
      result: command.result,
      votes: command.votes,
      special_interest_attendee_ids: command.special_interest_attendee_ids,
      summary: command.summary,
      reason: command.reason,
      meeting_revision: context.meeting.revision,
    })

    return new MeetingResolutionEntity({
      meetingRevision: fields.meeting_revision,
      agendaItemId: fields.agenda_item_id,
      meetingId: fields.meeting_id,
      baseRevision: fields.expected_revision,
      result: fields.result,
      votes: fields.votes,
      specialInterestAttendeeIds: fields.special_interest_attendee_ids,
      summary: fields.summary,
      reason: fields.reason,
    })
  }
}
