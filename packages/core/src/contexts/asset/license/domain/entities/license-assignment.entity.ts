import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"

type LicenseAssignmentContext = Readonly<{
  /** 会社の暦日。割り当てた日と回収した日は今日より後にできない。 */
  today: string
  /** 記録する担当者の従業員。 */
  employeeId: string
}>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: LicenseAssignmentChangeValue
  /** 割り当てた担当者の従業員。 */
  assignedBy: string
  /** 回収した担当者の従業員。回収するまでは null。 */
  revokedBy: string | null
}>

/**
 * 従業員への割当。割り当てるときは契約が有効で、空いた席があり、同じ従業員に回収していない割当が無いことを確かめる。
 * 回収は割り当てた内容を変えずに、回収した日と担当者を足す。
 */
export class LicenseAssignmentEntity {
  readonly version
  readonly assignedBy
  readonly revokedBy

  constructor(props: Props) {
    this.version = props.version
    this.assignedBy = props.assignedBy
    this.revokedBy = props.revokedBy

    if ((this.version.revoked_on === null) !== (this.revokedBy === null)) {
      throw new Error("inconsistent license assignment")
    }

    Object.freeze(this)
  }

  static assign(
    command: LicenseAssignmentChangeValue,
    /** 割り当てる時点の契約と席の状況。データベースのtriggerも同じ条件で確かめる。 */
    usage: Readonly<{
      license: Readonly<{ id: string; status: "active" | "ended"; seats: number }> | null
      /** 回収していない割当の数。 */
      assigned: number
      /** 同じ従業員に回収していない割当があるか。 */
      held: boolean
    }>,
    context: LicenseAssignmentContext,
  ): LicenseAssignmentEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("license_assignment_revision_conflict")
    }

    if (command.revoked_on !== null || command.assigned_on > context.today) {
      return new ConflictError("invalid_license_assignment")
    }

    if (usage.license?.status !== "active" || usage.license.id !== command.license_id) {
      return new ConflictError("license_unavailable")
    }

    if (usage.held) {
      return new ConflictError("license_already_assigned")
    }

    if (usage.assigned >= usage.license.seats) {
      return new ConflictError("license_seats_exhausted")
    }

    return new LicenseAssignmentEntity({
      version: command,
      assignedBy: context.employeeId,
      revokedBy: null,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  revoke(
    command: LicenseAssignmentChangeValue,
    context: LicenseAssignmentContext,
  ): LicenseAssignmentEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("license_assignment_revision_conflict")
    }

    if (
      this.revokedBy !== null ||
      !command.hasSameAssignment(this.version) ||
      command.revoked_on === null ||
      command.revoked_on > context.today
    ) {
      return new ConflictError("invalid_license_assignment")
    }

    return new LicenseAssignmentEntity({
      version: command,
      assignedBy: this.assignedBy,
      revokedBy: context.employeeId,
    })
  }
}
