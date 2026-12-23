import { ConflictError } from "@open-base/core/lib/errors"
import type { AffiliationNoteChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-note-change.value"

type Props = Readonly<{ version: AffiliationNoteChangeValue }>

/** 所属へのメモの版。所属は最初の版から変えず、取り下げたメモには版を足さない。 */
export class AffiliationNoteEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: AffiliationNoteChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("affiliation_note_revision_conflict")
    }

    return new AffiliationNoteEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: AffiliationNoteChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("affiliation_note_revision_conflict")
    }

    if (this.version.status === "retracted") {
      return new ConflictError("affiliation_note_retracted")
    }

    if (command.id !== this.id || command.affiliation_id !== this.version.affiliation_id) {
      return new ConflictError("affiliation_note_subject_fixed")
    }

    return new AffiliationNoteEntity({ version: command })
  }
}
