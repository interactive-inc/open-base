import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"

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
    const command = new ObjectiveIndicatorValue({
      id: props.id,
      expected_revision: props.expected_revision,
      objective_id: props.objective_id,
      name: props.name,
      definition: props.definition,
      unit: props.unit,
      method: props.method,
      scale: props.scale,
      target: props.target,
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.indicatorsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const objective = await this.deps.objectivesRepository.latest(props.objective_id)

    if (!objective || !objective.isVisibleTo(props.viewer)) {
      return new ConflictError("objective_unavailable")
    }

    if (!objective.isManagedBy(props.viewer.employeeId)) {
      return new ConflictError("objective_manager_required")
    }

    if (objective.status !== "active") {
      return new ConflictError("objective_finalized")
    }

    const indicator = loaded.latest
      ? loaded.latest.change(command)
      : ObjectiveIndicatorEntity.open(command)

    if (indicator instanceof ApplicationError) {
      return indicator
    }

    return this.deps.indicatorsRepository.save(indicator, props.key, props.viewer)
  }
}
