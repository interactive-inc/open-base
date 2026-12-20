import {
  objectiveIndicatorCommandSchema,
  type ObjectiveIndicatorCommand,
} from "@open-base/core/goal/objective/domain/objective-command"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import {
  canManageObjective,
  canViewObjective,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"

type Context = Readonly<{
  indicators: Pick<ObjectiveIndicatorRepository, "load" | "save">
  objectives: Pick<ObjectiveRepository, "latest" | "requireManageable">
}>

/** 合成側が Company の公開操作から用意する。 */
export type ObjectiveIndicatorPreparation = Readonly<{ viewer: ObjectiveViewer }>

/**
 * 指標の版を一つ足す。測る目標の登録した人か今の責任者だけが、有効な目標に足せる。閲覧できない目標は無い目標と
 * 区別しない。目標が保存までに閉じられたり責任者が替わったりすれば、同じバッチの検査が保存を取り消す。
 */
export async function saveObjectiveIndicator(
  c: Context,
  input: ObjectiveIndicatorCommand,
  key: string,
  preparation: ObjectiveIndicatorPreparation,
) {
  const command = objectiveIndicatorCommandSchema.parse(input)
  const { replay, latest } = await c.indicators.load(command.id, key)
  if (replay) {
    const { status: _status, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const { viewer } = preparation
  const objective = await c.objectives.latest(command.objective_id)
  if (!objective || !canViewObjective(objective.snapshot, viewer)) return "objective_unavailable"
  if (!canManageObjective(objective.snapshot, viewer.employeeId))
    return "objective_manager_required"
  if (objective.snapshot.status !== "active") return "objective_finalized"
  const indicator = ObjectiveIndicatorEntity.change(latest, command)
  if (typeof indicator === "string") return indicator
  return c.indicators.save(indicator, key, [
    c.objectives.requireManageable(command.objective_id, viewer.employeeId),
  ])
}
