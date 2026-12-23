import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"

type Deps = Readonly<{
  measurementsRepository: ObjectiveMeasurementRepository
  indicatorsRepository: ObjectiveIndicatorRepository
  objectivesRepository: ObjectiveRepository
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
  /** 会社の暦日。 */
  today: string
  /** 記録する人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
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
    const command = new ObjectiveMeasurementValue({
      id: props.id,
      expected_revision: props.expected_revision,
      indicator_id: props.indicator_id,
      indicator_revision: props.indicator_revision,
      measured_on: props.measured_on,
      value: props.value,
      evidence: props.evidence,
      source: props.source,
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.measurementsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const definition = await this.deps.indicatorsRepository.definition(
      props.indicator_id,
      props.indicator_revision,
    )

    if (!definition.indicator) {
      return new ConflictError("objective_indicator_unavailable")
    }

    const objective = await this.deps.objectivesRepository.latest(
      definition.indicator.version.objective_id,
    )

    if (!objective || !objective.isVisibleTo(props.viewer)) {
      return new ConflictError("objective_unavailable")
    }

    if (objective.status !== "active") {
      return new ConflictError("objective_finalized")
    }

    const context = { today: props.today, employeeId: props.viewer.employeeId }

    const measurement = loaded.latest
      ? loaded.latest.change(command, definition, context)
      : ObjectiveMeasurementEntity.open(command, definition, context)

    if (measurement instanceof ApplicationError) {
      return measurement
    }

    return this.deps.measurementsRepository.save(measurement, props.key, props.viewer)
  }
}
