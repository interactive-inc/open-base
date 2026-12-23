import { ConflictError } from "@open-base/core/lib/errors"
import type { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"

type Props = Readonly<{ version: AffiliationRoleChangeValue }>

/**
 * 所属に付けた決裁の流れでの役割の版。所属と役割は最初の版から変えず、取り下げた役割には版を足さない。確かめた日は
 * 記録する日より後にしない。
 */
export class AffiliationRoleEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: AffiliationRoleChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("affiliation_role_revision_conflict")
    }

    if (command.checked_on > today) {
      return new ConflictError("affiliation_role_checked_in_future")
    }

    return new AffiliationRoleEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: AffiliationRoleChangeValue, today: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("affiliation_role_revision_conflict")
    }

    if (this.version.status === "retracted") {
      return new ConflictError("affiliation_role_retracted")
    }

    if (
      command.id !== this.id ||
      command.affiliation_id !== this.version.affiliation_id ||
      command.role !== this.version.role
    ) {
      return new ConflictError("affiliation_role_subject_fixed")
    }

    if (command.checked_on > today) {
      return new ConflictError("affiliation_role_checked_in_future")
    }

    return new AffiliationRoleEntity({ version: command })
  }
}
