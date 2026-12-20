import {
  licenseAssignmentCommandSchema,
  type LicenseAssignmentCommand,
} from "@open-base/core/asset/license/domain/license-command"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

type Store = Pick<LicenseAssignmentRepository, "load" | "usage" | "save">

/** 合成側が Company の公開操作から用意する。 */
export type LicenseAssignmentPreparation = Readonly<{
  /** 会社の暦日。 */
  today: string
  /** 記録する担当者の従業員。 */
  employeeId: string
  /** 割り当てる従業員が今日在籍しているか。 */
  isActiveEmployee: (employeeId: string) => Promise<boolean>
}>

/**
 * 割当の版を一つ足す。版0から割り当て、版1から回収する。割り当てるときは席の空きと同じ従業員の割当を読んで
 * 確かめ、同時の割当で席数を超える方はtriggerが拒否する。回収は従業員の在籍を問わない。
 */
export async function saveLicenseAssignment(
  store: Store,
  input: LicenseAssignmentCommand,
  key: string,
  preparation: LicenseAssignmentPreparation,
) {
  const command = licenseAssignmentCommandSchema.parse(input)
  const { replay, latest } = await store.load(command.id, key)
  if (replay) {
    const { assigned_by: _assigned, revoked_by: _revoked, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  if ((latest?.expected_revision ?? -1) + 1 !== command.expected_revision)
    return "license_assignment_revision_conflict"
  const context = { today: preparation.today, employeeId: preparation.employeeId }
  if (command.expected_revision === 1) {
    const revoked = LicenseAssignmentEntity.revoke(latest, command, context)
    return typeof revoked === "string" ? revoked : store.save(revoked, key, [])
  }
  const usage = await store.usage(command.license_id, command.employee_id)
  const assigned = LicenseAssignmentEntity.assign(command, usage, context)
  if (typeof assigned === "string") return assigned
  if (!(await preparation.isActiveEmployee(command.employee_id)))
    return "license_assignee_unavailable"
  return store.save(assigned, key, [])
}
