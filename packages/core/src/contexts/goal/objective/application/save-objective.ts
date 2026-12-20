import {
  MAX_OBJECTIVE_DEPTH,
  objectiveCommandSchema,
  type ObjectiveCommand,
} from "@open-base/core/goal/objective/domain/objective-command"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import {
  canViewObjective,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

type Context = Readonly<{
  objectives: Pick<
    ObjectiveRepository,
    "load" | "ancestors" | "requireVisible" | "requireUnchanged" | "save"
  >
}>

/** 合成側が Company の公開操作から用意する。 */
export type ObjectivePreparation = Readonly<{
  /** 記録する人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
  /** 担当の組織が今日あるか。 */
  isActiveOrganization: (organizationUnitId: string) => Promise<boolean>
  /** 指定の従業員が全員、今日在籍しているか。 */
  areActiveEmployees: (employeeIds: readonly string[]) => Promise<boolean>
}>

/**
 * 目標の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。担当の組織、責任者、新しく加えた
 * 閲覧者は今日の Company で確かめる。上位の目標は閲覧できて有効な最新の版に限り、たどった版が保存まで変わらないことを
 * 同じバッチで確かめる。
 */
export async function saveObjective(
  c: Context,
  input: ObjectiveCommand,
  key: string,
  preparation: ObjectivePreparation,
) {
  const command = objectiveCommandSchema.parse(input)
  const { replay, latest } = await c.objectives.load(command.id, key)
  if (replay) {
    const { created_by: _created, status: _status, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const { viewer } = preparation
  const objective = ObjectiveEntity.change(latest, command, { employeeId: viewer.employeeId })
  if (typeof objective === "string") return objective
  if (
    objective.checksOrganization &&
    !(await preparation.isActiveOrganization(command.organization_id))
  )
    return "objective_organization_unavailable"
  if (objective.checksOwner && !(await preparation.areActiveEmployees([command.owner_id])))
    return "objective_owner_unavailable"
  if (
    objective.addedViewers.length > 0 &&
    !(await preparation.areActiveEmployees(objective.addedViewers))
  )
    return "objective_viewer_unavailable"
  const references: D1PreparedStatement[] = []
  if (objective.checksParent && command.parent) {
    const chain = await c.objectives.ancestors(command.parent.id)
    const parent = chain[0]
    if (
      !parent ||
      parent.revision !== command.parent.revision ||
      parent.snapshot.status !== "active" ||
      !canViewObjective(parent.snapshot, viewer)
    )
      return "objective_parent_unavailable"
    if (chain.some((step) => step.snapshot.id === command.id)) return "objective_parent_cycle"
    if (chain.length >= MAX_OBJECTIVE_DEPTH) return "objective_hierarchy_too_deep"
    references.push(
      c.objectives.requireVisible(command.parent, viewer),
      c.objectives.requireUnchanged(
        chain.map((step) => ({ id: step.snapshot.id, revision: step.revision })),
      ),
    )
  }
  return c.objectives.save(objective, key, references)
}
