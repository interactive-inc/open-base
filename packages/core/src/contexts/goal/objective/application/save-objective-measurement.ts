import {
  objectiveMeasurementCommandSchema,
  type ObjectiveMeasurementCommand,
} from "@open-base/core/goal/objective/domain/objective-command"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import {
  canViewObjective,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { ObjectiveIndicatorRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-indicator.repository"
import type { ObjectiveMeasurementRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective-measurement.repository"

type Context = Readonly<{
  measurements: Pick<ObjectiveMeasurementRepository, "load" | "save">
  indicators: Pick<ObjectiveIndicatorRepository, "definition">
  objectives: Pick<ObjectiveRepository, "latest" | "requireVisible">
}>

/** 合成側が Company の公開操作から用意する。 */
export type ObjectiveMeasurementPreparation = Readonly<{
  /** 会社の暦日。 */
  today: string
  /** 記録する人と、その人の今日の主務の組織。 */
  viewer: ObjectiveViewer
}>

/**
 * 実績値の版を一つ足す。閲覧の範囲に入る有効な目標の指標に限り、記録は指標の最新の版を指す。閲覧できない目標は
 * 無い目標と区別しない。目標が保存までに閉じられたり範囲から外れたりすれば、同じバッチの検査が保存を取り消す。
 */
export async function saveObjectiveMeasurement(
  c: Context,
  input: ObjectiveMeasurementCommand,
  key: string,
  preparation: ObjectiveMeasurementPreparation,
) {
  const command = objectiveMeasurementCommandSchema.parse(input)
  const { replay, latest } = await c.measurements.load(command.id, key)
  if (replay) {
    const {
      objective_id: _objective,
      recorded_by: _recorded,
      status: _status,
      ...stored
    } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const { viewer } = preparation
  const definition = await c.indicators.definition(command.indicator_id, command.indicator_revision)
  if (!definition.indicator) return "objective_indicator_unavailable"
  const objective = await c.objectives.latest(definition.indicator.objective_id)
  if (!objective || !canViewObjective(objective.snapshot, viewer)) return "objective_unavailable"
  if (objective.snapshot.status !== "active") return "objective_finalized"
  const measurement = ObjectiveMeasurementEntity.change(latest, command, definition, {
    today: preparation.today,
    employeeId: viewer.employeeId,
  })
  if (typeof measurement === "string") return measurement
  return c.measurements.save(measurement, key, [
    c.objectives.requireVisible(
      { id: objective.snapshot.id, revision: objective.revision },
      viewer,
    ),
  ])
}
