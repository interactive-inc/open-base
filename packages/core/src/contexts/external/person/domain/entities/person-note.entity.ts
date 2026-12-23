import { ConflictError } from "@open-base/core/lib/errors"
import type { PersonNoteChangeValue } from "@open-base/core/external/person/domain/values/person-note-change.value"

type Props = Readonly<{ version: PersonNoteChangeValue }>

/** 人物へのメモの版。人物は最初の版から変えず、取り下げたメモには版を足さない。 */
export class PersonNoteEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: PersonNoteChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("person_note_revision_conflict")
    }

    return new PersonNoteEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: PersonNoteChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("person_note_revision_conflict")
    }

    if (this.version.status === "retracted") {
      return new ConflictError("person_note_retracted")
    }

    if (command.id !== this.id || command.person_id !== this.version.person_id) {
      return new ConflictError("person_note_subject_fixed")
    }

    return new PersonNoteEntity({ version: command })
  }
}
