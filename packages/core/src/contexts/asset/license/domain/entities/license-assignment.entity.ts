import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"
import {
  assignmentFieldsSchema,
  isOrderedAssignment,
} from "@open-base/core/asset/license/lib/license-constraints"
import { z } from "zod"
import type { LicenseSnapshot } from "@open-base/core/asset/license/domain/entities/license.entity"

export const licenseAssignmentSnapshotSchema = assignmentFieldsSchema
  .extend({
    /** 割り当てた担当者の従業員。 */
    assigned_by: z.uuid(),
    /** 回収した担当者の従業員。回収するまでは null。 */
    revoked_by: z.uuid().nullable(),
  })
  .refine(isOrderedAssignment, "revoked before assigned")
  .refine((value) => (value.revoked_on === null) === (value.revoked_by === null), "revocation")
export type LicenseAssignmentSnapshot = z.infer<typeof licenseAssignmentSnapshotSchema>

/** 割り当てる時点の契約と席の状況。合成側が読み、データベースのtriggerも同じ条件で確かめる。 */
export type LicenseSeatUsage = Readonly<{
  license: LicenseSnapshot | null
  /** 回収していない割当の数。 */
  assigned: number
  /** 同じ従業員に回収していない割当があるか。 */
  held: boolean
}>

type LicenseAssignmentContext = Readonly<{
  /** 会社の暦日。割り当てた日と回収した日は今日より後にできない。 */
  today: string
  /** 記録する担当者の従業員。 */
  employeeId: string
}>

type Props = Readonly<{
  id: string
  expectedRevision: 0 | 1
  licenseId: string
  employeeId: string
  assignedOn: string
  revokedOn: string | null
  assignedBy: string
  revokedBy: string | null
  reason: string | undefined
}>

/**
 * 従業員への割当。割り当てるときは契約が有効で、空いた席があり、同じ従業員に回収していない割当が無いことを確かめる。
 * 回収は割り当てた内容を変えずに、回収した日と担当者を足す。
 */
export class LicenseAssignmentEntity {
  readonly id
  readonly expectedRevision
  readonly licenseId
  readonly employeeId
  readonly assignedOn
  readonly revokedOn
  readonly assignedBy
  readonly revokedBy
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.licenseId = props.licenseId
    this.employeeId = props.employeeId
    this.assignedOn = props.assignedOn
    this.revokedOn = props.revokedOn
    this.assignedBy = props.assignedBy
    this.revokedBy = props.revokedBy
    this.reason = props.reason
    Object.freeze(this)
  }

  static assign(
    input: LicenseAssignmentChangeValue,
    usage: LicenseSeatUsage,
    context: LicenseAssignmentContext,
  ): LicenseAssignmentEntity | ApplicationError {
    const next = new LicenseAssignmentChangeValue(input)

    if (next.expected_revision !== 0) {
      return new ConflictError("license_assignment_revision_conflict")
    }

    if (next.revoked_on !== null || next.assigned_on > context.today) {
      return new ConflictError("invalid_license_assignment")
    }

    if (usage.license?.status !== "active" || usage.license.id !== next.license_id) {
      return new ConflictError("license_unavailable")
    }

    if (usage.held) {
      return new ConflictError("license_already_assigned")
    }

    if (usage.assigned >= usage.license.seats) {
      return new ConflictError("license_seats_exhausted")
    }

    const fields: Readonly<LicenseAssignmentSnapshot> = Object.freeze({
      id: next.id,
      expected_revision: next.expected_revision,
      license_id: next.license_id,
      employee_id: next.employee_id,
      assigned_on: next.assigned_on,
      revoked_on: next.revoked_on,
      ...(next.reason === undefined ? {} : { reason: next.reason }),
      assigned_by: context.employeeId,
      revoked_by: null,
    })

    return new LicenseAssignmentEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      licenseId: fields.license_id,
      employeeId: fields.employee_id,
      assignedOn: fields.assigned_on,
      revokedOn: fields.revoked_on,
      assignedBy: fields.assigned_by,
      revokedBy: fields.revoked_by,
      reason: fields.reason,
    })
  }

  static revoke(
    previous: LicenseAssignmentSnapshot | null,
    input: LicenseAssignmentChangeValue,
    context: LicenseAssignmentContext,
  ): LicenseAssignmentEntity | ApplicationError {
    const next = new LicenseAssignmentChangeValue(input)

    if (!previous || previous.expected_revision + 1 !== next.expected_revision) {
      return new ConflictError("license_assignment_revision_conflict")
    }

    if (
      previous.revoked_on !== null ||
      previous.id !== next.id ||
      previous.license_id !== next.license_id ||
      previous.employee_id !== next.employee_id ||
      previous.assigned_on !== next.assigned_on ||
      next.revoked_on === null ||
      next.revoked_on > context.today
    ) {
      return new ConflictError("invalid_license_assignment")
    }

    const fields: Readonly<LicenseAssignmentSnapshot> = Object.freeze({
      id: next.id,
      expected_revision: next.expected_revision,
      license_id: next.license_id,
      employee_id: next.employee_id,
      assigned_on: next.assigned_on,
      revoked_on: next.revoked_on,
      ...(next.reason === undefined ? {} : { reason: next.reason }),
      assigned_by: previous.assigned_by,
      revoked_by: context.employeeId,
    })

    return new LicenseAssignmentEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      licenseId: fields.license_id,
      employeeId: fields.employee_id,
      assignedOn: fields.assigned_on,
      revokedOn: fields.revoked_on,
      assignedBy: fields.assigned_by,
      revokedBy: fields.revoked_by,
      reason: fields.reason,
    })
  }
}
