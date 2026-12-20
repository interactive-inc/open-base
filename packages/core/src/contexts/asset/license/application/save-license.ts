import {
  licenseCommandSchema,
  type LicenseCommand,
  type LicenseContract,
} from "@open-base/core/asset/license/domain/license-command"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"
import type { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

type Context = Readonly<{
  licenses: Pick<LicenseRepository, "load" | "save">
  assignments: Pick<LicenseAssignmentRepository, "countActive">
}>

/** 合成側が Company と契約の台帳の公開操作から用意する。 */
export type LicensePreparation = Readonly<{
  /** 担当者が今日在籍しているか。 */
  isActiveEmployee: (employeeId: string) => Promise<boolean>
  /** 参照する契約の版が有効かを、版の追記と同じバッチで確かめる文。 */
  contract: (contract: LicenseContract) => readonly D1PreparedStatement[]
}>

/**
 * 契約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 席数を減らす変更と終了は、回収していない割当の数を読んで確かめ、同時の割当はtriggerが拒否する。
 */
export async function saveLicense(
  c: Context,
  input: LicenseCommand,
  key: string,
  preparation: LicensePreparation,
) {
  const command = licenseCommandSchema.parse(input)
  const { replay, latest } = await c.licenses.load(command.id, key)
  if (replay) {
    const { status: _status, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const assigned = latest ? ((await c.assignments.countActive([latest.id])).get(latest.id) ?? 0) : 0
  const license = LicenseEntity.change(latest, command, { assigned })
  if (typeof license === "string") return license
  if (license.checksOwner && !(await preparation.isActiveEmployee(license.snapshot.owner_id)))
    return "license_owner_unavailable"
  const { contract } = license.snapshot
  return c.licenses.save(
    license,
    key,
    license.checksContract && contract ? preparation.contract(contract) : [],
  )
}
