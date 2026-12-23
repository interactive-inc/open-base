import { ConflictError } from "@open-base/core/lib/errors"
import type { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"

type Props = Readonly<{ version: DepartmentChangeValue }>

/**
 * 社外の組織の部署の版。組織は最初の版から変えない。期間の並びの形は `DepartmentChangeValue` が、組織の中の木としての
 * 整合は `CheckDepartmentTreeService` が確かめる。
 */
export class DepartmentEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: DepartmentChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("department_revision_conflict")
    }

    return new DepartmentEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: DepartmentChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("department_revision_conflict")
    }

    if (command.id !== this.id || command.organization_id !== this.version.organization_id) {
      return new ConflictError("department_organization_fixed")
    }

    return new DepartmentEntity({ version: command })
  }
}
