import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"

type Deps = Readonly<{
  licenseAssignmentRepository: LicenseAssignmentRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  license_id: string
  employee_id: string
  assigned_on: string
  revoked_on: string | null
  revocation_reference?: string
  reason?: string | undefined
  key: string
  /** 会社の暦日。 */
  today: string
  /** 記録する担当者の従業員。 */
  actorEmployeeId: string
  /** 割り当てる従業員が今日在籍しているか。 */
  isAssigneeActive: boolean
}>

/**
 * 割当の版を一つ足す。版0から割り当て、版1から回収する。割り当てるときは席の空きと同じ従業員の割当を読んで
 * 確かめ、同時の割当で席数を超える方はtriggerが拒否する。回収は従業員の在籍を問わない。
 */
export class RecordLicenseAssignment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new LicenseAssignmentChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      license_id: props.license_id,
      employee_id: props.employee_id,
      assigned_on: props.assigned_on,
      revoked_on: props.revoked_on,
      revocation_reference: props.revocation_reference,
      reason: props.reason,
    })

    const loaded = await this.deps.licenseAssignmentRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("license_assignment_revision_conflict")
    }

    const context = { today: props.today, employeeId: props.actorEmployeeId }

    const assignment = loaded.latest
      ? loaded.latest.revoke(command, context)
      : LicenseAssignmentEntity.assign(
          command,
          await this.deps.licenseAssignmentRepository.usage(props.license_id, props.employee_id),
          context,
        )

    if (assignment instanceof ApplicationError) {
      return assignment
    }

    if (!loaded.latest && !props.isAssigneeActive) {
      return new ConflictError("license_assignee_unavailable")
    }

    return this.deps.licenseAssignmentRepository.save(assignment, props.key)
  }
}
