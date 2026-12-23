import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import type { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import type { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: MinutesChangeValue
  /** 議事録を書いたときの会議の版。 */
  meetingRevision: number
  /** 議題ごとの決議の版。議題の識別子の順に並べる。 */
  resolutionRevisions: { agenda_item_id: string; revision: number }[]
  /** 訂正する確定の版。訂正の版とその下書きだけが持つ。 */
  correctsRevision: number | null
}>

/** 議事録の版を足すときに読む、会議の最新の版、議題ごとの決議の最新の版、署名、要求の主体。 */
type MinutesContext = Readonly<{
  meeting: MeetingEntity | null
  resolutions: ReadonlyArray<Readonly<{ agenda_item_id: string; revision: number }>>
  signatures: readonly MinutesSignatureEntity[]
  decidedByHuman: boolean
}>

/**
 * 議事録の版。開催した会議の最新の版に対して下書きを重ね、最後の下書きと同じ内容の版で確定する。確定には議題のすべてに
 * 決議の記録を求め、下書きのときと会議の版と決議の版が変わっていないことを確かめる。取締役会では出席した取締役と監査役、
 * 監査役会では出席した監査役の全員について、確定する下書きの版に検証の済んだ署名を求める。監査役会の議事録は作成した
 * 取締役を持たない。確定した版の後は、理由を付けた訂正の下書きだけを足し、訂正の
 * 理由は確定まで同じにする。確定は人の本人に限る。
 */
export class MinutesEntity {
  readonly version
  readonly meetingRevision
  readonly resolutionRevisions
  readonly correctsRevision

  constructor(props: Props) {
    this.version = props.version
    this.meetingRevision = props.meetingRevision
    this.resolutionRevisions = props.resolutionRevisions
    this.correctsRevision = props.correctsRevision
    Object.freeze(this)
  }

  /** 最初の下書き。確定は直前の下書きを求めるので、最初の版では受け付けない。 */
  static open(command: MinutesChangeValue, context: MinutesContext) {
    if (command.expected_revision !== 0) {
      return new ConflictError("resolution_minutes_revision_conflict")
    }

    const meeting = MinutesEntity.meetingFor(command, context.meeting)

    if (meeting instanceof ApplicationError) {
      return meeting
    }

    if (command.correction_reason !== null) {
      return new ConflictError("resolution_minutes_correction_invalid")
    }

    if (command.status === "confirmed") {
      return new ConflictError("resolution_minutes_draft_required")
    }

    return new MinutesEntity({
      version: command,
      meetingRevision: meeting.revision,
      resolutionRevisions: MinutesEntity.revisionsFor(meeting, context.resolutions),
      correctsRevision: null,
    })
  }

  /** 記録の識別子は会議の識別子。 */
  get id() {
    return this.version.meeting_id
  }

  get revision() {
    return this.version.revision
  }

  get isConfirmed() {
    return this.version.status === "confirmed"
  }

  /** 次の版。確定した版の後は、理由を付けた訂正の下書きだけを足す。 */
  change(command: MinutesChangeValue, context: MinutesContext) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("resolution_minutes_revision_conflict")
    }

    const meeting = MinutesEntity.meetingFor(command, context.meeting)

    if (meeting instanceof ApplicationError) {
      return meeting
    }

    if (
      this.isConfirmed
        ? command.correction_reason === null || command.status !== "draft"
        : command.correction_reason !== this.version.correction_reason
    ) {
      return new ConflictError("resolution_minutes_correction_invalid")
    }

    const next = new MinutesEntity({
      version: command,
      meetingRevision: meeting.revision,
      resolutionRevisions: MinutesEntity.revisionsFor(meeting, context.resolutions),
      correctsRevision: this.isConfirmed ? this.revision : this.correctsRevision,
    })

    return (next.isConfirmed ? this.confirmationFailure(next, meeting, context) : null) ?? next
  }

  /** 議事録を書ける会議。作成した取締役を持てるのは、取締役の任期で出席した人だけで、監査役会では持たない。 */
  private static meetingFor(command: MinutesChangeValue, meeting: MeetingEntity | null) {
    if (!meeting) {
      return new NotFoundError("resolution_meeting_not_found")
    }

    if (meeting.version.status !== "held") {
      return new ConflictError("resolution_meeting_not_held")
    }

    if (
      command.author_attendee_id !== null &&
      (meeting.version.body === "audit_board" ||
        !meeting.version.hasDirector(command.author_attendee_id))
    ) {
      return new ConflictError("resolution_minutes_author_invalid")
    }

    return meeting
  }

  /** 会議の最新の版にある議題の、決議の版。 */
  private static revisionsFor(meeting: MeetingEntity, resolutions: MinutesContext["resolutions"]) {
    const agenda = new Set(meeting.version.agenda.map((item) => item.id))

    return resolutions
      .filter((resolution) => agenda.has(resolution.agenda_item_id))
      .map((resolution) => ({
        agenda_item_id: resolution.agenda_item_id,
        revision: resolution.revision,
      }))
      .sort((left, right) => left.agenda_item_id.localeCompare(right.agenda_item_id))
  }

  /** この下書きを確定できない理由。下書きのときから内容、会議の版、決議の版が変わっていないことを確かめる。 */
  private confirmationFailure(
    next: MinutesEntity,
    meeting: MeetingEntity,
    context: Pick<MinutesContext, "signatures" | "decidedByHuman">,
  ) {
    if (!this.version.hasSameContent(next.version)) {
      return new ConflictError("resolution_minutes_content_changed")
    }

    if (this.meetingRevision !== next.meetingRevision) {
      return new ConflictError("resolution_minutes_meeting_changed")
    }

    if (next.resolutionRevisions.length !== meeting.version.agenda.length) {
      return new ConflictError("resolution_minutes_results_missing")
    }

    if (JSON.stringify(this.resolutionRevisions) !== JSON.stringify(next.resolutionRevisions)) {
      return new ConflictError("resolution_minutes_results_changed")
    }

    if (meeting.unsignedSigners(this.revision, context.signatures).length > 0) {
      return new ConflictError("resolution_minutes_signatures_missing")
    }

    return context.decidedByHuman ? null : new ForbiddenError("resolution_human_decision_required")
  }
}
