import {
  minutesCommandSchema,
  minutesRequireSignatures,
  storedMinutesSchema,
  type MinutesCommand,
  type StoredMinutesCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type { MeetingVersion } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import {
  unsignedSigners,
  type StoredMinutesSignature,
} from "@open-base/core/governance/resolution/domain/values/minutes-signatures.value"

export type MinutesFailure =
  | "resolution_minutes_revision_conflict"
  | "resolution_meeting_not_found"
  | "resolution_meeting_not_held"
  | "resolution_minutes_author_invalid"
  | "resolution_minutes_correction_invalid"
  | "resolution_minutes_draft_required"
  | "resolution_minutes_content_changed"
  | "resolution_minutes_meeting_changed"
  | "resolution_minutes_results_missing"
  | "resolution_minutes_results_changed"
  | "resolution_minutes_signatures_missing"
  | "resolution_human_decision_required"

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
const content = (value: MinutesCommand | StoredMinutesCommand) =>
  JSON.stringify([
    value.form,
    value.proceedings,
    value.statements,
    value.author_attendee_id,
    value.notes,
    value.original,
    value.correction_reason,
  ])

/**
 * 議事録の版。開催した会議の最新の版に対して下書きを重ね、最後の下書きと同じ内容の版で確定する。確定には議題のすべてに
 * 決議の記録を求め、下書きのときと会議の版と決議の版が変わっていないことを確かめる。取締役会では出席した取締役と監査役、
 * 監査役会では出席した監査役の全員について、確定する下書きの版に検証の済んだ署名を求める。監査役会の議事録は作成した
 * 取締役を持たない。確定した版の後は、理由を付けた訂正の下書きだけを足し、訂正の
 * 理由は確定まで同じにする。確定は人の本人に限る。
 */
export class MinutesEntity {
  private constructor(readonly snapshot: Readonly<StoredMinutesCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: MinutesVersion | null,
    input: MinutesCommand,
    context: MinutesContext,
  ): MinutesEntity | MinutesFailure {
    const command = minutesCommandSchema.parse(input)
    if ((previous?.revision ?? 0) !== command.expected_revision)
      return "resolution_minutes_revision_conflict"
    const meeting = context.meeting
    if (!meeting) return "resolution_meeting_not_found"
    if (meeting.snapshot.status !== "held") return "resolution_meeting_not_held"
    if (
      command.author_attendee_id !== null &&
      (meeting.snapshot.body === "audit_board" ||
        !meeting.snapshot.attendees.some(
          (attendee) => attendee.id === command.author_attendee_id && attendee.kind === "director",
        ))
    )
      return "resolution_minutes_author_invalid"

    let correctsRevision: number | null = null
    if (!previous) {
      if (command.correction_reason !== null) return "resolution_minutes_correction_invalid"
    } else if (previous.snapshot.status === "confirmed") {
      if (command.correction_reason === null || command.status !== "draft")
        return "resolution_minutes_correction_invalid"
      correctsRevision = previous.revision
    } else {
      if (command.correction_reason !== previous.snapshot.correction_reason)
        return "resolution_minutes_correction_invalid"
      correctsRevision = previous.snapshot.corrects_revision
    }

    const agenda = new Set(meeting.snapshot.agenda.map((item) => item.id))
    const resolutions = context.resolutions
      .filter((resolution) => agenda.has(resolution.agenda_item_id))
      .map((resolution) => ({
        agenda_item_id: resolution.agenda_item_id,
        revision: resolution.revision,
      }))
      .sort((left, right) => left.agenda_item_id.localeCompare(right.agenda_item_id))

    if (command.status === "confirmed") {
      if (!previous || previous.snapshot.status !== "draft")
        return "resolution_minutes_draft_required"
      if (content(previous.snapshot) !== content(command))
        return "resolution_minutes_content_changed"
      if (previous.snapshot.meeting_revision !== meeting.revision)
        return "resolution_minutes_meeting_changed"
      if (resolutions.length !== agenda.size) return "resolution_minutes_results_missing"
      if (JSON.stringify(previous.snapshot.resolution_revisions) !== JSON.stringify(resolutions))
        return "resolution_minutes_results_changed"
      if (
        minutesRequireSignatures(meeting.snapshot.body) &&
        unsignedSigners(meeting.snapshot, previous.revision, context.signatures).length > 0
      )
        return "resolution_minutes_signatures_missing"
      if (!context.decidedByHuman) return "resolution_human_decision_required"
    }

    return new MinutesEntity(
      Object.freeze(
        storedMinutesSchema.parse({
          ...command,
          meeting_revision: meeting.revision,
          resolution_revisions: resolutions,
          corrects_revision: correctsRevision,
        }),
      ),
    )
  }
}

/** 保存した版から、受け取った内容だけを取り出す。 */
export function minutesCommandOf(stored: StoredMinutesCommand): MinutesCommand {
  const {
    meeting_revision: _meeting,
    resolution_revisions: _resolutions,
    corrects_revision: _corrects,
    ...command
  } = stored
  return command
}
