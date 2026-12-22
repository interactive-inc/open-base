import {
  AffiliationChangeValue,
  type AffiliationNoteCommand,
} from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

export type AffiliationNoteFailure =
  | "affiliation_note_revision_conflict"
  | "affiliation_note_subject_fixed"
  | "affiliation_note_retracted"

type Props = Readonly<{
  id: string
  baseRevision: number
  affiliationId: string
  body: string
  status: "active" | "retracted"
  reason: string | undefined
}>

/** 所属へのメモの版。所属は最初の版から変えず、取り下げたメモには版を足さない。 */
export class AffiliationNoteEntity {
  readonly id
  readonly baseRevision
  readonly affiliationId
  readonly body
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.affiliationId = props.affiliationId
    this.body = props.body
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: AffiliationNoteCommand | null,
    input: AffiliationNoteCommand,
  ): AffiliationNoteEntity | AffiliationNoteFailure {
    const next = Object.freeze(AffiliationChangeValue.affiliationNoteCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "affiliation_note_revision_conflict"
    if (previous?.status === "retracted") return "affiliation_note_retracted"
    if (previous && (previous.id !== next.id || previous.affiliation_id !== next.affiliation_id))
      return "affiliation_note_subject_fixed"
    return new AffiliationNoteEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      affiliationId: next.affiliation_id,
      body: next.body,
      status: next.status,
      reason: next.reason,
    })
  }
}
