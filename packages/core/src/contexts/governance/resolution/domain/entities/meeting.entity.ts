import {
  meetingCommandSchema,
  storedMeetingSchema,
  type FrozenReferences,
  type MeetingCommand,
  type StoredMeetingCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"

export type MeetingFailure =
  | "resolution_meeting_revision_conflict"
  | "resolution_meeting_body_fixed"
  | "resolution_meeting_closed"
  | "resolution_meeting_status_invalid"
  | "resolution_meeting_held_in_future"

/** 記録した会議の版。 */
export type MeetingVersion = Readonly<{ revision: number; snapshot: StoredMeetingCommand }>

/** 会議の版を足すときに合成側が用意する、会社の今日と、出席者ごとに固定した会議の日の版。 */
export type MeetingContext = Readonly<{ today: string; frozen: FrozenReferences }>

/**
 * 株主総会か取締役会の版。会議体は最初の版から変えない。取りやめた会議には版を足さず、開催した会議を予定や取りやめに
 * 戻さない。開催した会議は今日より後の日にしない。出席する取締役、監査役、株主は、合成側が会議の日の版を読んで固定した
 * ものを持つ。会議を開く手続きの適否と定足数は判定しない。
 */
export class MeetingEntity {
  private constructor(readonly snapshot: Readonly<StoredMeetingCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: MeetingVersion | null,
    input: MeetingCommand,
    context: MeetingContext,
  ): MeetingEntity | MeetingFailure {
    const command = meetingCommandSchema.parse(input)
    if ((previous?.revision ?? 0) !== command.expected_revision)
      return "resolution_meeting_revision_conflict"
    if (previous) {
      if (previous.snapshot.body !== command.body) return "resolution_meeting_body_fixed"
      if (previous.snapshot.status === "cancelled") return "resolution_meeting_closed"
      if (previous.snapshot.status === "held" && command.status !== "held")
        return "resolution_meeting_status_invalid"
    }
    if (command.status === "held" && command.held_on > context.today)
      return "resolution_meeting_held_in_future"
    const next = storedMeetingSchema.parse({ ...command, frozen: context.frozen })
    if (!frozenMatches(next)) throw new Error("frozen references do not match the attendees")
    return new MeetingEntity(Object.freeze(next))
  }
}

/** 固定した版が、取締役、監査役、株主の出席者とそれぞれ一つずつ対応するか。 */
function frozenMatches(meeting: StoredMeetingCommand) {
  const officers = meeting.attendees.flatMap((attendee) =>
    attendee.kind === "director" || attendee.kind === "auditor"
      ? [`${attendee.id}:${attendee.office_assignment_id}`]
      : [],
  )
  const shareholders = meeting.attendees.flatMap((attendee) =>
    attendee.kind === "shareholder" ? [`${attendee.id}:${attendee.shareholder_id}`] : [],
  )
  const same = (left: string[], right: string[]) =>
    JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
  return (
    same(
      officers,
      meeting.frozen.officers.map((item) => `${item.attendee_id}:${item.office_assignment_id}`),
    ) &&
    same(
      shareholders,
      meeting.frozen.shareholders.map((item) => `${item.attendee_id}:${item.shareholder_id}`),
    )
  )
}

/** 保存した版から、受け取った内容だけを取り出す。冪等な再送で受け取った内容と比べるため。 */
export function meetingCommandOf(stored: StoredMeetingCommand): MeetingCommand {
  const { frozen: _, ...command } = stored
  return command
}
