import {
  PersonChangeValue,
  type PersonNoteCommand,
} from "@open-base/core/external/person/domain/values/person-change.value"

export type PersonNoteFailure =
  | "person_note_revision_conflict"
  | "person_note_subject_fixed"
  | "person_note_retracted"

type Props = Readonly<{
  id: string
  baseRevision: number
  personId: string
  body: string
  status: "active" | "retracted"
  reason: string | undefined
}>

/** 人物へのメモの版。人物は最初の版から変えず、取り下げたメモには版を足さない。 */
export class PersonNoteEntity {
  readonly id
  readonly baseRevision
  readonly personId
  readonly body
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.personId = props.personId
    this.body = props.body
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: PersonNoteCommand | null,
    input: PersonNoteCommand,
  ): PersonNoteEntity | PersonNoteFailure {
    const next = Object.freeze(PersonChangeValue.personNoteCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "person_note_revision_conflict"
    if (previous?.status === "retracted") return "person_note_retracted"
    if (previous && (previous.id !== next.id || previous.person_id !== next.person_id))
      return "person_note_subject_fixed"
    return new PersonNoteEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      personId: next.person_id,
      body: next.body,
      status: next.status,
      reason: next.reason,
    })
  }
}
