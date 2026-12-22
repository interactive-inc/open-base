import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import {
  ObjectiveVisibilityService,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

type Deps = Readonly<{
  measurementsRepository: ObjectiveMeasurementRepository
  objectivesRepository: ObjectiveRepository
}>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  viewer: ObjectiveViewer
}>

/**
 * 実績値を全ての版ごと消す。消せるのは最新の版を記録した人か、測る目標の登録した人か今の責任者で、取り消した実績値も
 * 消せる。閲覧できない目標の実績値は無い実績値と区別しない。読んだ最新の版を前提にし、消したことは監査に残す。再送は
 * 無い実績値として返す。
 */
export class DeleteObjectiveMeasurement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })
    const measurement = await this.deps.measurementsRepository.latest(command.id)
    const objective =
      measurement &&
      (await this.deps.objectivesRepository.latest(measurement.snapshot.objective_id))
    if (
      !measurement ||
      !objective ||
      !objectiveVisibilityService.canViewObjective(objective.snapshot, props.viewer)
    )
      return new NotFoundError("objective_measurement_unavailable")
    if (
      measurement.snapshot.recorded_by !== props.viewer.employeeId &&
      !objectiveVisibilityService.canManageObjective(objective.snapshot, props.viewer.employeeId)
    )
      return new ConflictError("objective_manager_required")
    if (measurement.revision !== command.expected_revision)
      return new ConflictError("objective_measurement_revision_conflict")
    const result = await this.deps.measurementsRepository.delete(command, props.viewer.employeeId)
    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable")
      return new NotFoundError("objective_measurement_unavailable", undefined, { cause: result })
    if (result instanceof ApplicationError)
      return new ConflictError("objective_measurement_revision_conflict", undefined, {
        cause: result,
      })
    return result
  }
}
