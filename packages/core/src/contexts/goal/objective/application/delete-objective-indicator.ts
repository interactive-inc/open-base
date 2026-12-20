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
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"

type Context = Readonly<{
  indicators: Pick<ObjectiveIndicatorRepository, "latest" | "delete">
  objectives: Pick<ObjectiveRepository, "latest">
}>

/**
 * 指標を全ての版ごと消す。消せるのは測る目標の登録した人か今の責任者で、閉じた目標の指標と廃止した指標も消せる。閲覧
 * できない目標の指標は無い指標と区別しない。実績値が残る指標は消さない。読んだ最新の版を前提にし、消したことは監査に
 * 残す。再送は無い指標として返す。
 */
export async function deleteObjectiveIndicator(
  c: Context,
  input: CatalogDeletionCommand,
  viewer: ObjectiveViewer,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const indicator = await c.indicators.latest(command.id)
  const objective = indicator && (await c.objectives.latest(indicator.snapshot.objective_id))
  if (!indicator || !objective || !canViewObjective(objective.snapshot, viewer))
    return "objective_indicator_unavailable"
  if (!canManageObjective(objective.snapshot, viewer.employeeId))
    return "objective_manager_required"
  if (indicator.revision !== command.expected_revision)
    return "objective_indicator_revision_conflict"
  const result = await c.indicators.delete(command, viewer.employeeId)
  if (result === "catalog_record_unavailable") return "objective_indicator_unavailable"
  if (result === "catalog_record_referenced") return "objective_indicator_referenced"
  if (typeof result === "string") return "objective_indicator_revision_conflict"
  return result
}
