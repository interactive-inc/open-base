import {
  personNoteCommandSchema,
  type PersonNoteCommand,
} from "@open-base/core/external/person/domain/person-command"

export type PersonNoteFailure =
  | "person_note_revision_conflict"
  | "person_note_subject_fixed"
  | "person_note_retracted"

/** 人物へのメモの版。人物は最初の版から変えず、取り下げたメモには版を足さない。 */
export class PersonNoteEntity {
  private constructor(readonly snapshot: Readonly<PersonNoteCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: PersonNoteCommand | null,
    input: PersonNoteCommand,
  ): PersonNoteEntity | PersonNoteFailure {
    const next = Object.freeze(personNoteCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "person_note_revision_conflict"
    if (previous?.status === "retracted") return "person_note_retracted"
    if (previous && (previous.id !== next.id || previous.person_id !== next.person_id))
      return "person_note_subject_fixed"
    return new PersonNoteEntity(next)
  }
}
