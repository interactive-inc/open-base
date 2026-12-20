import { z } from "zod"
import {
  decimalScale,
  objectiveMeasurementCommandSchema,
  type ObjectiveMeasurementCommand,
} from "@open-base/core/goal/objective/domain/objective-command"
import type { ObjectiveIndicatorSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"

export const objectiveMeasurementSnapshotSchema = objectiveMeasurementCommandSchema.extend({
  /** 測る目標。記録した時点の指標の版から写し、版を足しても変えない。 */
  objective_id: z.uuid(),
  /** この版を記録した人の従業員。 */
  recorded_by: z.uuid(),
  status: z.enum(["recorded", "void"]),
})
export type ObjectiveMeasurementSnapshot = z.infer<typeof objectiveMeasurementSnapshotSchema>

export type ObjectiveMeasurementFailure =
  | "objective_measurement_revision_conflict"
  | "objective_measurement_void"
  | "objective_indicator_unavailable"
  | "objective_indicator_revised"
  | "invalid_objective_measurement"

/** 記録する時点の指標。合成側が読み、データベースのtriggerも同じ条件で確かめる。 */
export type ObjectiveMeasurementDefinition = Readonly<{
  /** 実績値が指す版の指標。 */
  indicator: ObjectiveIndicatorSnapshot | null
  /** 指標の最新の版の番号。 */
  latestRevision: number | null
}>

export type ObjectiveMeasurementContext = Readonly<{
  /** 会社の暦日。実績の時点は今日より後にできない。 */
  today: string
  /** 記録する人の従業員。 */
  employeeId: string
}>

/**
 * 実績値の版。記録するときは指標の最新の版を指し、値は指標の桁数で書く。訂正は同じ指標の版のまま値、時点、根拠を
 * 改め、取消は内容を変えずに版を足す。取り消した実績値には版を足さない。定義を改定しても、前の実績値は当時の版を指す。
 */
export class ObjectiveMeasurementEntity {
  private constructor(readonly snapshot: Readonly<ObjectiveMeasurementSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: ObjectiveMeasurementSnapshot | null,
    input: ObjectiveMeasurementCommand,
    definition: ObjectiveMeasurementDefinition,
    context: ObjectiveMeasurementContext,
  ): ObjectiveMeasurementEntity | ObjectiveMeasurementFailure {
    const next = objectiveMeasurementCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "objective_measurement_revision_conflict"
    if (previous?.status === "void") return "objective_measurement_void"
    const { indicator } = definition
    if (!previous) {
      if (next.action !== "record") return "invalid_objective_measurement"
      if (!indicator || indicator.status !== "active" || indicator.id !== next.indicator_id)
        return "objective_indicator_unavailable"
      if (definition.latestRevision !== next.indicator_revision)
        return "objective_indicator_revised"
    } else {
      if (
        previous.id !== next.id ||
        previous.indicator_id !== next.indicator_id ||
        previous.indicator_revision !== next.indicator_revision ||
        next.action === "record"
      )
        return "invalid_objective_measurement"
      if (!indicator || indicator.id !== next.indicator_id) return "objective_indicator_unavailable"
      if (next.action === "void") {
        const { action: _a, reason: _r, expected_revision: _e, ...kept } = next
        const {
          action: _pa,
          reason: _pr,
          expected_revision: _pe,
          status: _s,
          objective_id: _o,
          recorded_by: _b,
          ...before
        } = previous
        if (JSON.stringify(kept) !== JSON.stringify(before)) return "invalid_objective_measurement"
      }
    }
    if (decimalScale(next.value) !== indicator.scale || next.measured_on > context.today)
      return "invalid_objective_measurement"
    return new ObjectiveMeasurementEntity(
      Object.freeze({
        ...next,
        objective_id: indicator.objective_id,
        recorded_by: context.employeeId,
        status: next.action === "void" ? "void" : "recorded",
      }),
    )
  }
}
