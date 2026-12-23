import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"

/** 記録する時点の指標。合成側が読み、データベースのtriggerも同じ条件で確かめる。 */
type ObjectiveMeasurementDefinition = Readonly<{
  /** 実績値が指す版の指標。 */
  indicator: ObjectiveIndicatorEntity | null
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
  /** 利用者が送った版。 */
  version: ObjectiveMeasurementValue
  /** 測る目標。記録した時点の指標の版から写し、版を足しても変えない。 */
  objectiveId: string
  /** この版を記録した人の従業員。 */
  recordedBy: string
}>

/**
 * 実績値の版。記録するときは指標の最新の版を指し、値は指標の桁数で書く。訂正は同じ指標の版のまま値、時点、根拠を
 * 改め、取消は内容を変えずに版を足す。取り消した実績値には版を足さない。定義を改定しても、前の実績値は当時の版を指す。
 */
export class ObjectiveMeasurementEntity {
  readonly version
  readonly objectiveId
  readonly recordedBy

  constructor(props: Props) {
    this.version = props.version
    this.objectiveId = props.objectiveId
    this.recordedBy = props.recordedBy
    Object.freeze(this)
  }

  static open(
    command: ObjectiveMeasurementValue,
    definition: ObjectiveMeasurementDefinition,
    context: ObjectiveMeasurementContext,
  ): ObjectiveMeasurementEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("objective_measurement_revision_conflict")
    }

    if (command.action !== "record") {
      return new ConflictError("invalid_objective_measurement")
    }

    if (
      !definition.indicator ||
      definition.indicator.status !== "active" ||
      definition.indicator.id !== command.indicator_id
    ) {
      return new ConflictError("objective_indicator_unavailable")
    }

    if (definition.latestRevision !== command.indicator_revision) {
      return new ConflictError("objective_indicator_revised")
    }

    return ObjectiveMeasurementEntity.measured(command, definition.indicator, context)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "void" ? "void" : "recorded"
  }

  /** 次の版。指標が改定や廃止の後でも、記録した時点の版のまま訂正と取消ができる。 */
  change(
    command: ObjectiveMeasurementValue,
    definition: ObjectiveMeasurementDefinition,
    context: ObjectiveMeasurementContext,
  ): ObjectiveMeasurementEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("objective_measurement_revision_conflict")
    }

    if (this.status === "void") {
      return new ConflictError("objective_measurement_void")
    }

    if (
      command.id !== this.id ||
      command.action === "record" ||
      !command.measuresSameIndicator(this.version)
    ) {
      return new ConflictError("invalid_objective_measurement")
    }

    if (!definition.indicator || definition.indicator.id !== command.indicator_id) {
      return new ConflictError("objective_indicator_unavailable")
    }

    if (command.action === "void" && !command.hasSameResult(this.version)) {
      return new ConflictError("invalid_objective_measurement")
    }

    return ObjectiveMeasurementEntity.measured(command, definition.indicator, context)
  }

  /** どの操作でも、値は指標の桁数で書き、時点は今日までにする。 */
  private static measured(
    command: ObjectiveMeasurementValue,
    indicator: ObjectiveIndicatorEntity,
    context: ObjectiveMeasurementContext,
  ): ObjectiveMeasurementEntity | ApplicationError {
    if (!indicator.version.isWrittenToScale(command.value) || command.measured_on > context.today) {
      return new ConflictError("invalid_objective_measurement")
    }

    return new ObjectiveMeasurementEntity({
      version: command,
      objectiveId: indicator.version.objective_id,
      recordedBy: context.employeeId,
    })
  }
}
