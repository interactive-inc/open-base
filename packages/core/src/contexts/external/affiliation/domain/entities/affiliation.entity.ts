import { ConflictError } from "@open-base/core/lib/errors"
import type { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

type Props = Readonly<{ version: AffiliationChangeValue }>

/**
 * 所属の版。人物、組織、部署は最初の版から変えない。異動は次の所属を足し、この所属の終了日と終わり方で記録する
 * ので、人物と組織の版は増えない。取り消した所属には版を足さない。
 */
export class AffiliationEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: AffiliationChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("affiliation_revision_conflict")
    }

    return new AffiliationEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: AffiliationChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("affiliation_revision_conflict")
    }

    if (this.version.status === "voided") {
      return new ConflictError("affiliation_voided")
    }

    if (
      command.id !== this.id ||
      command.person_id !== this.version.person_id ||
      command.organization_id !== this.version.organization_id ||
      command.department_id !== this.version.department_id
    ) {
      return new ConflictError("affiliation_subject_fixed")
    }

    return new AffiliationEntity({ version: command.carriedFrom(this.version) })
  }

  /** この版を足した依頼の再送か。部署の名前を省いた依頼は、この版が引き継いだ名前と比べる。 */
  isRecordOf(command: AffiliationChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }
}
