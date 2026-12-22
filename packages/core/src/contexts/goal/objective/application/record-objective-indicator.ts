import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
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
  id: string
  expected_revision: number
  objective_id: string
  name: string
  definition: string
  unit: string
  method: string
  scale: number
  target: string
  action: "revise" | "define" | "retire"
  reason?: string | undefined
  key: string
  /** 記録する人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
}>

/**
 * 指標の版を一つ足す。測る目標の登録した人か今の責任者だけが、有効な目標に足せる。閲覧できない目標は無い目標と
 * 区別しない。目標が保存までに閉じられたり責任者が替わったりすれば、同じバッチの検査が保存を取り消す。
 */
export class RecordObjectiveIndicator {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.indicatorsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["status"])

      return sameJson(stored, omitKeys(props, ["key", "viewer"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const viewer = props.viewer
    const objective = await this.deps.objectivesRepository.latest(props.objective_id)

    if (!objective || !objectiveVisibilityService.canViewObjective(objective.snapshot, viewer)) {
      return new ConflictError("objective_unavailable")
    }

    if (!objectiveVisibilityService.canManageObjective(objective.snapshot, viewer.employeeId)) {
      return new ConflictError("objective_manager_required")
    }

    if (objective.snapshot.status !== "active") {
      return new ConflictError("objective_finalized")
    }

    const indicator = ObjectiveIndicatorEntity.change(latest, omitKeys(props, ["key", "viewer"]))

    if (indicator instanceof ApplicationError) {
      return indicator
    }

    return this.deps.indicatorsRepository.save(indicator, props.key, viewer)
  }
}
