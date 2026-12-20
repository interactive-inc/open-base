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
import type { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"

type Context = Readonly<{
  measurements: Pick<ObjectiveMeasurementRepository, "latest" | "delete">
  objectives: Pick<ObjectiveRepository, "latest">
}>

/**
 * 実績値を全ての版ごと消す。消せるのは最新の版を記録した人か、測る目標の登録した人か今の責任者で、取り消した実績値も
 * 消せる。閲覧できない目標の実績値は無い実績値と区別しない。読んだ最新の版を前提にし、消したことは監査に残す。再送は
 * 無い実績値として返す。
 */
export async function deleteObjectiveMeasurement(
  c: Context,
  input: CatalogDeletionCommand,
  viewer: ObjectiveViewer,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const measurement = await c.measurements.latest(command.id)
  const objective = measurement && (await c.objectives.latest(measurement.snapshot.objective_id))
  if (!measurement || !objective || !canViewObjective(objective.snapshot, viewer))
    return "objective_measurement_unavailable"
  if (
    measurement.snapshot.recorded_by !== viewer.employeeId &&
    !canManageObjective(objective.snapshot, viewer.employeeId)
  )
    return "objective_manager_required"
  if (measurement.revision !== command.expected_revision)
    return "objective_measurement_revision_conflict"
  const result = await c.measurements.delete(command, viewer.employeeId)
  if (result === "catalog_record_unavailable") return "objective_measurement_unavailable"
  if (typeof result === "string") return "objective_measurement_revision_conflict"
  return result
}
