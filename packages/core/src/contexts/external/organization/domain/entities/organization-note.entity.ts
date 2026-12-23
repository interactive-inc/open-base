import { ConflictError } from "@open-base/core/lib/errors"
import type { OrganizationNoteChangeValue } from "@open-base/core/external/organization/domain/values/organization-note-change.value"

type Props = Readonly<{ version: OrganizationNoteChangeValue }>

/** 組織か部署へのメモの版。対象は最初の版から変えず、取り下げたメモには版を足さない。 */
export class OrganizationNoteEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: OrganizationNoteChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("organization_note_revision_conflict")
    }

    return new OrganizationNoteEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: OrganizationNoteChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("organization_note_revision_conflict")
    }

    if (this.version.status === "retracted") {
      return new ConflictError("organization_note_retracted")
    }

    if (
      command.id !== this.id ||
      command.organization_id !== this.version.organization_id ||
      command.department_id !== this.version.department_id
    ) {
      return new ConflictError("organization_note_subject_fixed")
    }

    return new OrganizationNoteEntity({ version: command })
  }
}
