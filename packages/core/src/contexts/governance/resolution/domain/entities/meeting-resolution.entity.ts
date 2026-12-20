import {
  meetingResolutionCommandSchema,
  storedMeetingResolutionSchema,
  type MeetingResolutionCommand,
  type StoredMeetingResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { MeetingVersion } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"

export type MeetingResolutionFailure =
  | "resolution_item_revision_conflict"
  | "resolution_meeting_not_found"
  | "resolution_meeting_not_held"
  | "resolution_agenda_item_not_found"
  | "resolution_item_meeting_fixed"
  | "resolution_result_kind_mismatch"
  | "resolution_special_interest_invalid"
  | "resolution_minutes_confirmed"
  | "resolution_human_decision_required"

/** 記録した決議の版。 */
export type MeetingResolutionVersion = Readonly<{
  revision: number
  snapshot: StoredMeetingResolutionCommand
}>

/** 決議を記録するときに読む、会議の最新の版、議事録が確定しているか、要求の主体。 */
export type MeetingResolutionContext = Readonly<{
  meeting: MeetingVersion | null
  /** 議事録の最新の版が確定しているか。確定している間は決議の版を足さない。 */
  minutesConfirmed: boolean
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
}>

/**
 * 議題ごとの決議の結果の版。開催した会議の最新の版にある議題だけに記録し、決議を求める議案には可決、否決、取り下げ、
 * 報告の事項には報告を記録する。特別の利害関係を持つ人は、取締役会に出席した取締役に限る。議事録が確定している間は版を
 * 足さず、訂正は議事録の訂正の下書きを始めてから行う。記録は人の本人に限る。決議が有効かは判定しない。
 */
export class MeetingResolutionEntity {
  private constructor(readonly snapshot: Readonly<StoredMeetingResolutionCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: MeetingResolutionVersion | null,
    input: MeetingResolutionCommand,
    context: MeetingResolutionContext,
  ): MeetingResolutionEntity | MeetingResolutionFailure {
    const command = meetingResolutionCommandSchema.parse(input)
    if ((previous?.revision ?? 0) !== command.expected_revision)
      return "resolution_item_revision_conflict"
    if (previous && previous.snapshot.meeting_id !== command.meeting_id)
      return "resolution_item_meeting_fixed"
    const meeting = context.meeting
    if (!meeting) return "resolution_meeting_not_found"
    if (meeting.snapshot.status !== "held") return "resolution_meeting_not_held"
    const item = meeting.snapshot.agenda.find((agenda) => agenda.id === command.agenda_item_id)
    if (!item) return "resolution_agenda_item_not_found"
    if ((item.kind === "report") !== (command.result === "reported"))
      return "resolution_result_kind_mismatch"
    const directors = new Set(
      meeting.snapshot.attendees
        .filter((attendee) => attendee.kind === "director")
        .map((attendee) => attendee.id),
    )
    if (
      command.special_interest_attendee_ids.length > 0 &&
      (meeting.snapshot.body !== "board" ||
        command.special_interest_attendee_ids.some((attendeeId) => !directors.has(attendeeId)))
    )
      return "resolution_special_interest_invalid"
    if (context.minutesConfirmed) return "resolution_minutes_confirmed"
    if (!context.decidedByHuman) return "resolution_human_decision_required"
    return new MeetingResolutionEntity(
      Object.freeze(
        storedMeetingResolutionSchema.parse({ ...command, meeting_revision: meeting.revision }),
      ),
    )
  }
}

/** 保存した版から、受け取った内容だけを取り出す。 */
export function meetingResolutionCommandOf(
  stored: StoredMeetingResolutionCommand,
): MeetingResolutionCommand {
  const { meeting_revision: _, ...command } = stored
  return command
}
