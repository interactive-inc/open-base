import { ConflictError } from "@open-base/core/lib/errors"
import type { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"

type Props = Readonly<{ version: OrganizationRelationChangeValue }>

/** 組織どうしの関係の版。二つの組織と種類は最初の版から変えず、取り違えた関係は消して記録し直す。 */
export class OrganizationRelationEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: OrganizationRelationChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("organization_relation_revision_conflict")
    }

    return new OrganizationRelationEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: OrganizationRelationChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("organization_relation_revision_conflict")
    }

    if (
      command.id !== this.id ||
      command.from_organization_id !== this.version.from_organization_id ||
      command.to_organization_id !== this.version.to_organization_id ||
      command.kind !== this.version.kind
    ) {
      return new ConflictError("organization_relation_subject_fixed")
    }

    return new OrganizationRelationEntity({ version: command })
  }
}
