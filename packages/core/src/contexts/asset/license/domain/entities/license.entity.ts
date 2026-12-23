import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: LicenseChangeValue
}>

/**
 * ソフトウェアの契約の版。席数は割当の数を下回れず、割当が残る契約は終了できない。終了した契約には版を足さない。
 */
export class LicenseEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: LicenseChangeValue): LicenseEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("license_revision_conflict")
    }

    if (command.action !== "register") {
      return new ConflictError("invalid_license_transition")
    }

    return new LicenseEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "end" ? "ended" : "active"
  }

  /** 次の版。`assigned` は回収していない割当の数で、データベースのtriggerも同じ条件で確かめる。 */
  change(
    command: LicenseChangeValue,
    usage: Readonly<{ assigned: number }>,
  ): LicenseEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("license_revision_conflict")
    }

    if (this.status === "ended") {
      return new ConflictError("license_ended")
    }

    if (command.id !== this.id || command.action === "register") {
      return new ConflictError("invalid_license_transition")
    }

    if (command.action === "end" && !command.hasSameTerms(this.version)) {
      return new ConflictError("invalid_license_transition")
    }

    if (command.action === "end" && usage.assigned > 0) {
      return new ConflictError("license_assignments_remaining")
    }

    if (command.seats < usage.assigned) {
      return new ConflictError("license_seats_below_assigned")
    }

    return new LicenseEntity({ version: command })
  }
}
