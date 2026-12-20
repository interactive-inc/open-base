import {
  targetCommandSchema,
  type TargetCommand,
} from "@open-base/core/commerce/target/domain/target-command"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"

type Context = Readonly<{ targets: Pick<TargetRepository, "load" | "save"> }>

/** 合成側が Company と会社目標の公開操作から用意する。 */
export type TargetPreparation = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
  /** 組織の単位が今日あるか。 */
  isActiveOrganization: (organizationUnitId: string) => Promise<boolean>
  /** 指定の従業員が全員、今日在籍しているか。 */
  areActiveEmployees: (employeeIds: readonly string[]) => Promise<boolean>
  /** 結び付ける会社目標が閲覧できて有効な最新の版であることを、保存と同じバッチで確かめる文。 */
  requireObjective: (
    reference: Readonly<{ id: string; revision: number }>,
  ) => Promise<D1PreparedStatement>
}>

/**
 * 営業目標の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。対象の組織か担当者、責任者、
 * 新しく加えた閲覧者は今日の Company で確かめ、新しく結び付けた会社目標は目標の公開操作で保存と同じバッチで確かめる。
 */
export async function saveTarget(
  c: Context,
  input: TargetCommand,
  key: string,
  preparation: TargetPreparation,
) {
  const command = targetCommandSchema.parse(input)
  const { replay, latest } = await c.targets.load(command.id, key)
  if (replay) {
    const { created_by: _created, status: _status, ...stored } = replay.record
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const target = TargetEntity.change(latest, command, { employeeId: preparation.employeeId })
  if (typeof target === "string") return target
  if (target.checksScope) {
    const { scope } = command
    if (
      scope.kind === "organization" &&
      !(await preparation.isActiveOrganization(scope.organization_id))
    )
      return "target_organization_unavailable"
    if (scope.kind === "employee" && !(await preparation.areActiveEmployees([scope.employee_id])))
      return "target_employee_unavailable"
  }
  if (target.checksOwner && !(await preparation.areActiveEmployees([command.owner_id])))
    return "target_owner_unavailable"
  if (
    target.addedViewers.length > 0 &&
    !(await preparation.areActiveEmployees(target.addedViewers))
  )
    return "target_viewer_unavailable"
  const references: D1PreparedStatement[] = []
  if (target.checksObjective && command.objective)
    references.push(await preparation.requireObjective(command.objective))
  return c.targets.save(target, key, references)
}
