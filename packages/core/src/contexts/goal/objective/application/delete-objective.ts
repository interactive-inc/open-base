import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import {
  ObjectiveVisibilityService,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

type Deps = Readonly<{
  objectivesRepository: ObjectiveRepository

  /** 合成側が他の業務の公開操作から用意する。 */

  /** 消す人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
  /** 他の業務の記録がこの目標を指していないことを、削除と同じバッチで確かめる文。 */
  unreferenced: (objectiveId: string) => readonly WriteEffect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 目標を全ての版ごと消す。目標は危険度の低い記録なので、閉じた目標も取り消した目標も消せる。消せるのは登録した人か今の
 * 責任者で、閲覧できない目標は無い目標と区別しない。最新の版で上位に置く目標、指標、実績値、他の業務からの参照が残る
 * 目標は消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い目標として返す。
 */
export class DeleteObjective {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)
    const viewer = this.deps.viewer
    const objective = await this.deps.objectivesRepository.latest(command.id)
    if (!objective || !objectiveVisibilityService.canViewObjective(objective.snapshot, viewer))
      return new NotFoundError("objective_unavailable")
    if (!objectiveVisibilityService.canManageObjective(objective.snapshot, viewer.employeeId))
      return new ConflictError("objective_manager_required")
    if (objective.revision !== command.expected_revision)
      return new ConflictError("objective_revision_conflict")
    const result = await this.deps.objectivesRepository.delete(
      command,
      viewer.employeeId,
      this.deps.unreferenced(command.id),
    )
    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable")
      return new NotFoundError("objective_unavailable", undefined, { cause: result })
    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict")
      return new ConflictError("objective_revision_conflict", undefined, { cause: result })
    if (result instanceof ApplicationError)
      return new ConflictError("objective_referenced", undefined, { cause: result })
    return result
  }
}
