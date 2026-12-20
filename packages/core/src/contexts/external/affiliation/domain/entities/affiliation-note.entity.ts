import {
  affiliationNoteCommandSchema,
  type AffiliationNoteCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"

export type AffiliationNoteFailure =
  | "affiliation_note_revision_conflict"
  | "affiliation_note_subject_fixed"
  | "affiliation_note_retracted"

/** 所属へのメモの版。所属は最初の版から変えず、取り下げたメモには版を足さない。 */
export class AffiliationNoteEntity {
  private constructor(readonly snapshot: Readonly<AffiliationNoteCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: AffiliationNoteCommand | null,
    input: AffiliationNoteCommand,
  ): AffiliationNoteEntity | AffiliationNoteFailure {
    const next = Object.freeze(affiliationNoteCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "affiliation_note_revision_conflict"
    if (previous?.status === "retracted") return "affiliation_note_retracted"
    if (previous && (previous.id !== next.id || previous.affiliation_id !== next.affiliation_id))
      return "affiliation_note_subject_fixed"
    return new AffiliationNoteEntity(next)
  }
}
