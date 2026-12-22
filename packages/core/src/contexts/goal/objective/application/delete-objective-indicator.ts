import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import {
  ObjectiveVisibilityService,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

type Deps = Readonly<{
  indicatorsRepository: ObjectiveIndicatorRepository
  objectivesRepository: ObjectiveRepository
}>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  viewer: ObjectiveViewer
}>

/**
 * 指標を全ての版ごと消す。消せるのは測る目標の登録した人か今の責任者で、閉じた目標の指標と廃止した指標も消せる。閲覧
 * できない目標の指標は無い指標と区別しない。実績値が残る指標は消さない。読んだ最新の版を前提にし、消したことは監査に
 * 残す。再送は無い指標として返す。
 */
export class DeleteObjectiveIndicator {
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
    const indicator = await this.deps.indicatorsRepository.latest(command.id)
    const objective =
      indicator && (await this.deps.objectivesRepository.latest(indicator.snapshot.objective_id))
    if (
      !indicator ||
      !objective ||
      !objectiveVisibilityService.canViewObjective(objective.snapshot, props.viewer)
    )
      return new NotFoundError("objective_indicator_unavailable")
    if (!objectiveVisibilityService.canManageObjective(objective.snapshot, props.viewer.employeeId))
      return new ConflictError("objective_manager_required")
    if (indicator.revision !== command.expected_revision)
      return new ConflictError("objective_indicator_revision_conflict")
    const result = await this.deps.indicatorsRepository.delete(command, props.viewer.employeeId)
    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable")
      return new NotFoundError("objective_indicator_unavailable", undefined, { cause: result })
    if (result instanceof ApplicationError && result.code === "catalog_record_referenced")
      return new ConflictError("objective_indicator_referenced", undefined, { cause: result })
    if (result instanceof ApplicationError)
      return new ConflictError("objective_indicator_revision_conflict", undefined, {
        cause: result,
      })
    return result
  }
}
