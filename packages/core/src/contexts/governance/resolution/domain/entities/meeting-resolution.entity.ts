import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import type { MeetingResolutionValue } from "@open-base/core/governance/resolution/domain/values/meeting-resolution.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: MeetingResolutionValue
  /** 決議を記録したときの会議の版。 */
  meetingRevision: number
}>

/** 決議を記録するときに読む、会議の最新の版、議事録が確定しているか、要求の主体。 */
type MeetingResolutionContext = Readonly<{
  meeting: MeetingEntity | null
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
  readonly version
  readonly meetingRevision

  constructor(props: Props) {
    this.version = props.version
    this.meetingRevision = props.meetingRevision
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: MeetingResolutionValue, context: MeetingResolutionContext) {
    if (command.expected_revision !== 0) {
      return new ConflictError("resolution_item_revision_conflict")
    }

    return MeetingResolutionEntity.settle(command, context)
  }

  /** 記録の識別子は議題の識別子。 */
  get id() {
    return this.version.agenda_item_id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。会議は最初の版から変えない。 */
  change(command: MeetingResolutionValue, context: MeetingResolutionContext) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("resolution_item_revision_conflict")
    }

    if (command.meeting_id !== this.version.meeting_id) {
      return new ConflictError("resolution_item_meeting_fixed")
    }

    return MeetingResolutionEntity.settle(command, context)
  }

  /** 最初の版と次の版に共通の確かめ。会議の最新の版に照らす。 */
  private static settle(command: MeetingResolutionValue, context: MeetingResolutionContext) {
    const meeting = context.meeting

    if (!meeting) {
      return new NotFoundError("resolution_meeting_not_found")
    }

    if (meeting.version.status !== "held") {
      return new ConflictError("resolution_meeting_not_held")
    }

    const item = meeting.version.agenda.find((agenda) => agenda.id === command.agenda_item_id)

    if (!item) {
      return new NotFoundError("resolution_agenda_item_not_found")
    }

    if ((item.kind === "report") !== (command.result === "reported")) {
      return new ConflictError("resolution_result_kind_mismatch")
    }

    if (
      command.special_interest_attendee_ids.length > 0 &&
      (meeting.version.body !== "board" ||
        command.special_interest_attendee_ids.some(
          (attendeeId) => !meeting.version.hasDirector(attendeeId),
        ))
    ) {
      return new ConflictError("resolution_special_interest_invalid")
    }

    if (context.minutesConfirmed) {
      return new ConflictError("resolution_minutes_confirmed")
    }

    if (!context.decidedByHuman) {
      return new ForbiddenError("resolution_human_decision_required")
    }

    return new MeetingResolutionEntity({ version: command, meetingRevision: meeting.revision })
  }
}
