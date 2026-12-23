import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { MinutesChangeValue } from "@open-base/core/governance/resolution/domain/values/minutes-change.value"
import {
  storedMinutesRules,
  type StoredMinutesCommand,
} from "@open-base/core/governance/resolution/lib/stored-minutes-rules"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"
import { omitKeys } from "@open-base/core/lib/utils"
import type { MeetingVersion } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import {
  minutesSignaturesRules,
  type StoredMinutesSignature,
} from "@open-base/core/governance/resolution/lib/minutes-signatures-rules"

/** 記録した議事録の版。 */
export type MinutesVersion = Readonly<{ revision: number; snapshot: StoredMinutesCommand }>

/** 議事録の版を足すときに読む、会議の最新の版、議題ごとの決議の最新の版、署名、要求の主体。 */
export type MinutesContext = Readonly<{
  meeting: MeetingVersion | null
  resolutions: ReadonlyArray<Readonly<{ agenda_item_id: string; revision: number }>>
  signatures: ReadonlyArray<StoredMinutesSignature>
  decidedByHuman: boolean
}>

/** 確定のときに下書きと同じであることを求める内容。 */
const content = (value: MinutesChangeValue | StoredMinutesCommand) =>
  JSON.stringify([
    value.form,
    value.proceedings,
    value.statements,
    value.author_attendee_id,
    value.notes,
    value.original,
    value.correction_reason,
  ])

type Props = Readonly<{
  meetingRevision: number
  resolutionRevisions: { agenda_item_id: string; revision: number }[]
  correctsRevision: number | null
  meetingId: string
  baseRevision: number
  status: "draft" | "confirmed"
  form: "paper" | "electronic"
  proceedings: string
  statements: string | null
  authorAttendeeId: string | null
  notes: string | null
  original: { attachment_id: string; sha256: string } | null
  correctionReason: string | null
}>

/**
 * 議事録の版。開催した会議の最新の版に対して下書きを重ね、最後の下書きと同じ内容の版で確定する。確定には議題のすべてに
 * 決議の記録を求め、下書きのときと会議の版と決議の版が変わっていないことを確かめる。取締役会では出席した取締役と監査役、
 * 監査役会では出席した監査役の全員について、確定する下書きの版に検証の済んだ署名を求める。監査役会の議事録は作成した
 * 取締役を持たない。確定した版の後は、理由を付けた訂正の下書きだけを足し、訂正の
 * 理由は確定まで同じにする。確定は人の本人に限る。
 */
export class MinutesEntity {
  readonly meetingRevision
  readonly resolutionRevisions
  readonly correctsRevision
  readonly meetingId
  readonly baseRevision
  readonly status
  readonly form
  readonly proceedings
  readonly statements
  readonly authorAttendeeId
  readonly notes
  readonly original
  readonly correctionReason

  private constructor(props: Props) {
    this.meetingRevision = props.meetingRevision
    this.resolutionRevisions = props.resolutionRevisions
    this.correctsRevision = props.correctsRevision
    this.meetingId = props.meetingId
    this.baseRevision = props.baseRevision
    this.status = props.status
    this.form = props.form
    this.proceedings = props.proceedings
    this.statements = props.statements
    this.authorAttendeeId = props.authorAttendeeId
    this.notes = props.notes
    this.original = props.original
    this.correctionReason = props.correctionReason
    Object.freeze(this)
  }

  /** 保存した版から、受け取った内容だけを取り出す。 */
  static commandOf(stored: StoredMinutesCommand): Readonly<MinutesChangeValue> {
    const command = omitKeys(stored, [
      "meeting_revision",
      "resolution_revisions",
      "corrects_revision",
    ])

    return command
  }

  static change(
    previous: MinutesVersion | null,
    input: MinutesChangeValue,
    context: MinutesContext,
  ): MinutesEntity | ApplicationError {
    const command = new MinutesChangeValue(input)

    if ((previous?.revision ?? 0) !== command.expected_revision) {
      return new ConflictError("resolution_minutes_revision_conflict")
    }

    if (!context.meeting) {
      return new NotFoundError("resolution_meeting_not_found")
    }

    if (context.meeting.snapshot.status !== "held") {
      return new ConflictError("resolution_meeting_not_held")
    }

    if (
      command.author_attendee_id !== null &&
      (context.meeting.snapshot.body === "audit_board" ||
        !context.meeting.snapshot.attendees.some(
          (attendee) => attendee.id === command.author_attendee_id && attendee.kind === "director",
        ))
    ) {
      return new ConflictError("resolution_minutes_author_invalid")
    }

    let correctsRevision: number | null = null

    if (!previous) {
      if (command.correction_reason !== null) {
        return new ConflictError("resolution_minutes_correction_invalid")
      }
    } else if (previous.snapshot.status === "confirmed") {
      if (command.correction_reason === null || command.status !== "draft") {
        return new ConflictError("resolution_minutes_correction_invalid")
      }

      correctsRevision = previous.revision
    } else {
      if (command.correction_reason !== previous.snapshot.correction_reason) {
        return new ConflictError("resolution_minutes_correction_invalid")
      }

      correctsRevision = previous.snapshot.corrects_revision
    }

    const agenda = new Set(context.meeting.snapshot.agenda.map((item) => item.id))

    const resolutions = context.resolutions
      .filter((resolution) => agenda.has(resolution.agenda_item_id))
      .map((resolution) => ({
        agenda_item_id: resolution.agenda_item_id,
        revision: resolution.revision,
      }))
      .sort((left, right) => left.agenda_item_id.localeCompare(right.agenda_item_id))

    if (command.status === "confirmed") {
      if (!previous || previous.snapshot.status !== "draft") {
        return new ConflictError("resolution_minutes_draft_required")
      }

      if (content(previous.snapshot) !== content(command)) {
        return new ConflictError("resolution_minutes_content_changed")
      }

      if (previous.snapshot.meeting_revision !== context.meeting.revision) {
        return new ConflictError("resolution_minutes_meeting_changed")
      }

      if (resolutions.length !== agenda.size) {
        return new ConflictError("resolution_minutes_results_missing")
      }

      if (JSON.stringify(previous.snapshot.resolution_revisions) !== JSON.stringify(resolutions)) {
        return new ConflictError("resolution_minutes_results_changed")
      }

      if (
        meetingBodyRules.minutesRequireSignatures(context.meeting.snapshot.body) &&
        minutesSignaturesRules.unsignedSigners(
          context.meeting.snapshot,
          previous.revision,
          context.signatures,
        ).length > 0
      ) {
        return new ConflictError("resolution_minutes_signatures_missing")
      }

      if (!context.decidedByHuman) {
        return new ForbiddenError("resolution_human_decision_required")
      }
    }

    const fields = storedMinutesRules.schema.parse({
      meeting_id: command.meeting_id,
      expected_revision: command.expected_revision,
      status: command.status,
      form: command.form,
      proceedings: command.proceedings,
      statements: command.statements,
      author_attendee_id: command.author_attendee_id,
      notes: command.notes,
      original: command.original,
      correction_reason: command.correction_reason,
      meeting_revision: context.meeting.revision,
      resolution_revisions: resolutions,
      corrects_revision: correctsRevision,
    })

    return new MinutesEntity({
      meetingRevision: fields.meeting_revision,
      resolutionRevisions: fields.resolution_revisions,
      correctsRevision: fields.corrects_revision,
      meetingId: fields.meeting_id,
      baseRevision: fields.expected_revision,
      status: fields.status,
      form: fields.form,
      proceedings: fields.proceedings,
      statements: fields.statements,
      authorAttendeeId: fields.author_attendee_id,
      notes: fields.notes,
      original: fields.original,
      correctionReason: fields.correction_reason,
    })
  }
}
