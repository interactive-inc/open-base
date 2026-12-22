import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  storedMeetingRules,
  type StoredMeetingCommand,
} from "@open-base/core/governance/resolution/lib/stored-meeting-rules"
import {
  frozenReferencesRules,
  type FrozenReferences,
} from "@open-base/core/governance/resolution/lib/frozen-references-rules"
import {
  MeetingChangeValue,
  type AgendaItem,
  type MeetingAttendee,
} from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import { ResolutionReferencesService } from "@open-base/core/governance/resolution/domain/services/resolution-references.service"

const resolutionReferencesService = new ResolutionReferencesService()

/** 記録した会議の版。 */
export type MeetingVersion = Readonly<{ revision: number; snapshot: StoredMeetingCommand }>

/** 会議の版を足すときに合成側が用意する、会社の今日と、出席者ごとに固定した会議の日の版。 */
type MeetingContext = Readonly<{ today: string; frozen: FrozenReferences }>

type Props = Readonly<{
  frozen: FrozenReferences
  id: string
  baseRevision: number
  body: "shareholders" | "board" | "audit_board"
  title: string
  heldOn: string
  openedAt: string
  closedAt: string | null
  place: string | null
  onlineMethod: string | null
  chairAttendeeId: string | null
  attendees: MeetingAttendee[]
  agenda: AgendaItem[]
  status: "cancelled" | "scheduled" | "held"
  reason: string
}>

/**
 * 株主総会、取締役会か監査役会の版。会議体は最初の版から変えない。取りやめた会議には版を足さず、開催した会議を予定や取りやめに
 * 戻さない。開催した会議は今日より後の日にしない。出席する取締役、監査役、会計参与、株主は、合成側が会議の日の版を
 * 読んで固定したものを持つ。再任の日に前の任期と後の任期の両方で同じ人を出席させると二度数えるので拒む。会議を開く
 * 手続きの適否と定足数は判定しない。
 */
export class MeetingEntity {
  readonly frozen
  readonly id
  readonly baseRevision
  readonly body
  readonly title
  readonly heldOn
  readonly openedAt
  readonly closedAt
  readonly place
  readonly onlineMethod
  readonly chairAttendeeId
  readonly attendees
  readonly agenda
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.frozen = props.frozen
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.body = props.body
    this.title = props.title
    this.heldOn = props.heldOn
    this.openedAt = props.openedAt
    this.closedAt = props.closedAt
    this.place = props.place
    this.onlineMethod = props.onlineMethod
    this.chairAttendeeId = props.chairAttendeeId
    this.attendees = props.attendees
    this.agenda = props.agenda
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 保存した版から、受け取った内容だけを取り出す。冪等な再送で受け取った内容と比べるため。 */
  static commandOf(stored: StoredMeetingCommand): Readonly<MeetingChangeValue> {
    const command = omitKeys(stored, ["frozen"])

    return command
  }

  static change(
    previous: MeetingVersion | null,
    input: MeetingChangeValue,
    context: MeetingContext,
  ): MeetingEntity | ApplicationError {
    const command = new MeetingChangeValue(input)

    if ((previous?.revision ?? 0) !== command.expected_revision) {
      return new ConflictError("resolution_meeting_revision_conflict")
    }

    if (previous) {
      if (previous.snapshot.body !== command.body) {
        return new ConflictError("resolution_meeting_body_fixed")
      }

      if (previous.snapshot.status === "cancelled") {
        return new ConflictError("resolution_meeting_closed")
      }

      if (previous.snapshot.status === "held" && command.status !== "held") {
        return new ConflictError("resolution_meeting_status_invalid")
      }
    }

    if (command.status === "held" && command.held_on > context.today) {
      return new ConflictError("resolution_meeting_held_in_future")
    }

    if (
      !resolutionReferencesService.frozenMatchesReferences(
        resolutionReferencesService.meetingReferences(command),
        context.frozen,
      )
    ) {
      throw new Error("frozen references do not match the attendees")
    }

    if (frozenReferencesRules.duplicateOfficerHolders(context.frozen.officers).length > 0) {
      return new ConflictError("resolution_officer_holder_duplicate")
    }

    const next = storedMeetingRules.schema.parse({
      id: command.id,
      expected_revision: command.expected_revision,
      body: command.body,
      title: command.title,
      held_on: command.held_on,
      opened_at: command.opened_at,
      closed_at: command.closed_at,
      place: command.place,
      online_method: command.online_method,
      chair_attendee_id: command.chair_attendee_id,
      attendees: command.attendees,
      agenda: command.agenda,
      status: command.status,
      reason: command.reason,
      frozen: context.frozen,
    })

    return new MeetingEntity({
      frozen: next.frozen,
      id: next.id,
      baseRevision: next.expected_revision,
      body: next.body,
      title: next.title,
      heldOn: next.held_on,
      openedAt: next.opened_at,
      closedAt: next.closed_at,
      place: next.place,
      onlineMethod: next.online_method,
      chairAttendeeId: next.chair_attendee_id,
      attendees: next.attendees,
      agenda: next.agenda,
      status: next.status,
      reason: next.reason,
    })
  }
}
