import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  ObjectiveMeasurementValue,
  type ObjectiveMeasurementCommand,
} from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { ObjectiveIndicatorSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"

export const objectiveMeasurementSnapshotSchema = ObjectiveMeasurementValue.schema.extend({
  /** 測る目標。記録した時点の指標の版から写し、版を足しても変えない。 */
  objective_id: z.uuid(),
  /** この版を記録した人の従業員。 */
  recorded_by: z.uuid(),
  status: z.enum(["recorded", "void"]),
})
export type ObjectiveMeasurementSnapshot = z.infer<typeof objectiveMeasurementSnapshotSchema>

/** 記録する時点の指標。合成側が読み、データベースのtriggerも同じ条件で確かめる。 */
export type ObjectiveMeasurementDefinition = Readonly<{
  /** 実績値が指す版の指標。 */
  indicator: ObjectiveIndicatorSnapshot | null
  /** 指標の最新の版の番号。 */
  latestRevision: number | null
}>

type ObjectiveMeasurementContext = Readonly<{
  /** 会社の暦日。実績の時点は今日より後にできない。 */
  today: string
  /** 記録する人の従業員。 */
  employeeId: string
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  indicatorId: string
  indicatorRevision: number
  measuredOn: string
  value: string
  evidence: string
  source: { kind: "manual" } | { kind: "import"; origin: string; retrieved_at: string }
  action: "void" | "record" | "correct"
  objectiveId: string
  recordedBy: string
  status: "void" | "recorded"
  reason: string | undefined
}>

/**
 * 実績値の版。記録するときは指標の最新の版を指し、値は指標の桁数で書く。訂正は同じ指標の版のまま値、時点、根拠を
 * 改め、取消は内容を変えずに版を足す。取り消した実績値には版を足さない。定義を改定しても、前の実績値は当時の版を指す。
 */
export class ObjectiveMeasurementEntity {
  readonly id
  readonly baseRevision
  readonly indicatorId
  readonly indicatorRevision
  readonly measuredOn
  readonly value
  readonly evidence
  readonly source
  readonly action
  readonly objectiveId
  readonly recordedBy
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.indicatorId = props.indicatorId
    this.indicatorRevision = props.indicatorRevision
    this.measuredOn = props.measuredOn
    this.value = props.value
    this.evidence = props.evidence
    this.source = props.source
    this.action = props.action
    this.objectiveId = props.objectiveId
    this.recordedBy = props.recordedBy
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: ObjectiveMeasurementSnapshot | null,
    input: ObjectiveMeasurementCommand,
    definition: ObjectiveMeasurementDefinition,
    context: ObjectiveMeasurementContext,
  ): ObjectiveMeasurementEntity | ApplicationError {
    const next = new ObjectiveMeasurementValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("objective_measurement_revision_conflict")
    }

    if (previous?.status === "void") {
      return new ConflictError("objective_measurement_void")
    }

    const indicator = definition.indicator

    if (!previous) {
      if (next.action !== "record") {
        return new ConflictError("invalid_objective_measurement")
      }

      if (!indicator || indicator.status !== "active" || indicator.id !== next.indicator_id) {
        return new ConflictError("objective_indicator_unavailable")
      }

      if (definition.latestRevision !== next.indicator_revision) {
        return new ConflictError("objective_indicator_revised")
      }
    } else {
      if (
        previous.id !== next.id ||
        previous.indicator_id !== next.indicator_id ||
        previous.indicator_revision !== next.indicator_revision ||
        next.action === "record"
      ) {
        return new ConflictError("invalid_objective_measurement")
      }

      if (!indicator || indicator.id !== next.indicator_id) {
        return new ConflictError("objective_indicator_unavailable")
      }

      if (next.action === "void") {
        const kept = omitKeys(next, ["action", "reason", "expected_revision"])

        const before = omitKeys(previous, [
          "action",
          "reason",
          "expected_revision",
          "status",
          "objective_id",
          "recorded_by",
        ])

        if (JSON.stringify(kept) !== JSON.stringify(before)) {
          return new ConflictError("invalid_objective_measurement")
        }
      }
    }

    if (
      objectiveFieldsRules.decimalScale(next.value) !== indicator.scale ||
      next.measured_on > context.today
    ) {
      return new ConflictError("invalid_objective_measurement")
    }

    return new ObjectiveMeasurementEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      indicatorId: next.indicator_id,
      indicatorRevision: next.indicator_revision,
      measuredOn: next.measured_on,
      value: next.value,
      evidence: next.evidence,
      source: next.source,
      action: next.action,
      objectiveId: indicator.objective_id,
      recordedBy: context.employeeId,
      status: next.action === "void" ? "void" : "recorded",
      reason: next.reason,
    })
  }
}
