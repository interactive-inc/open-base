import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"

/** 合成側が Company の公開操作から用意する。 */
export type LicenseAssignmentReferences = Readonly<{
  /** 会社の暦日。 */
  today: string
  /** 記録する担当者の従業員。 */
  employeeId: string
  /** 割り当てる従業員が今日在籍しているか。 */
  isActiveEmployee: (employeeId: string) => Promise<boolean>
}>

type Deps = Readonly<{
  licenseAssignmentRepository: LicenseAssignmentRepository
}> &
  LicenseAssignmentReferences

type Props = Readonly<{
  id: string
  expected_revision: 0 | 1
  license_id: string
  employee_id: string
  assigned_on: string
  revoked_on: string | null
  reason?: string | undefined
  key: string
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
    const loaded = await this.deps.licenseAssignmentRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay) {
      const stored = omitKeys(replay.snapshot, ["assigned_by", "revoked_by"])
      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    if ((latest?.expected_revision ?? -1) + 1 !== props.expected_revision)
      return new ConflictError("license_assignment_revision_conflict")
    const context = {
      today: this.deps.today,
      employeeId: this.deps.employeeId,
    }
    if (props.expected_revision === 1) {
      const revoked = LicenseAssignmentEntity.revoke(latest, omitKeys(props, ["key"]), context)
      return revoked instanceof ApplicationError
        ? revoked
        : this.deps.licenseAssignmentRepository.save(revoked, props.key, [])
    }
    const usage = await this.deps.licenseAssignmentRepository.usage(
      props.license_id,
      props.employee_id,
    )
    const assigned = LicenseAssignmentEntity.assign(omitKeys(props, ["key"]), usage, context)
    if (assigned instanceof ApplicationError) return assigned
    if (!(await this.deps.isActiveEmployee(props.employee_id)))
      return new ConflictError("license_assignee_unavailable")
    return this.deps.licenseAssignmentRepository.save(assigned, props.key, [])
  }
}
