import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import {
  canManageObjective,
  canViewObjective,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"

type Context = Readonly<{ objectives: Pick<ObjectiveRepository, "latest" | "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type ObjectiveDeletionPreparation = Readonly<{
  /** 消す人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
  /** 他の業務の記録がこの目標を指していないことを、削除と同じバッチで確かめる文。 */
  unreferenced: (objectiveId: string) => readonly D1PreparedStatement[]
}>

/**
 * 目標を全ての版ごと消す。目標は危険度の低い記録なので、閉じた目標も取り消した目標も消せる。消せるのは登録した人か今の
 * 責任者で、閲覧できない目標は無い目標と区別しない。最新の版で上位に置く目標、指標、実績値、他の業務からの参照が残る
 * 目標は消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い目標として返す。
 */
export async function deleteObjective(
  c: Context,
  input: CatalogDeletionCommand,
  preparation: ObjectiveDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const { viewer } = preparation
  const objective = await c.objectives.latest(command.id)
  if (!objective || !canViewObjective(objective.snapshot, viewer)) return "objective_unavailable"
  if (!canManageObjective(objective.snapshot, viewer.employeeId))
    return "objective_manager_required"
  if (objective.revision !== command.expected_revision) return "objective_revision_conflict"
  const result = await c.objectives.delete(
    command,
    viewer.employeeId,
    preparation.unreferenced(command.id),
  )
  if (result === "catalog_record_unavailable") return "objective_unavailable"
  if (result === "catalog_revision_conflict") return "objective_revision_conflict"
  if (typeof result === "string") return "objective_referenced"
  return result
}
