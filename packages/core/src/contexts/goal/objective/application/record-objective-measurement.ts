import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import {
  ObjectiveVisibilityService,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

type Deps = Readonly<{
  measurementsRepository: ObjectiveMeasurementRepository
  indicatorsRepository: ObjectiveIndicatorRepository
  objectivesRepository: ObjectiveRepository

  /** 合成側が Company の公開操作から用意する。 */

  /** 会社の暦日。 */
  today: string
  /** 記録する人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  indicator_id: string
  indicator_revision: number
  measured_on: string
  value: string
  evidence: string
  source: { kind: "manual" } | { kind: "import"; origin: string; retrieved_at: string }
  action: "void" | "record" | "correct"
  reason?: string | undefined
  key: string
}>

/**
 * 実績値の版を一つ足す。閲覧の範囲に入る有効な目標の指標に限り、記録は指標の最新の版を指す。閲覧できない目標は
 * 無い目標と区別しない。目標が保存までに閉じられたり範囲から外れたりすれば、同じバッチの検査が保存を取り消す。
 */
export class RecordObjectiveMeasurement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.measurementsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay) {
      const stored = omitKeys(replay.snapshot, ["objective_id", "recorded_by", "status"])
      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const viewer = this.deps.viewer
    const definition = await this.deps.indicatorsRepository.definition(
      props.indicator_id,
      props.indicator_revision,
    )
    if (!definition.indicator) return new ConflictError("objective_indicator_unavailable")
    const objective = await this.deps.objectivesRepository.latest(definition.indicator.objective_id)
    if (!objective || !objectiveVisibilityService.canViewObjective(objective.snapshot, viewer))
      return new ConflictError("objective_unavailable")
    if (objective.snapshot.status !== "active") return new ConflictError("objective_finalized")
    const measurement = ObjectiveMeasurementEntity.change(
      latest,
      omitKeys(props, ["key"]),
      definition,
      {
        today: this.deps.today,
        employeeId: viewer.employeeId,
      },
    )
    if (measurement instanceof ApplicationError) return measurement
    return this.deps.measurementsRepository.save(measurement, props.key, [
      this.deps.objectivesRepository.requireVisible(
        { id: objective.snapshot.id, revision: objective.revision },
        viewer,
      ),
    ])
  }
}
