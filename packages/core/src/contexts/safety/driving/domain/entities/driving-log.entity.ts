import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string; now: Date }>

type Props = Readonly<{
  id: string
  baseRevision: number
  driverEmployeeId: string
  vehicleId: string
  duty?: Readonly<{ from: string; to: string }>
  startedAt: string
  endedAt: string
  distanceKm: number | null
  note: string | null
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 運転の日誌の一件の版。最初の版は理由を持たず、二つ目からの版は理由を持つ。運転者は変えず、取り消した記録には版を足さない。
 * 運転を終えた日時は今より後にせず、版を記録した日は今日。運転の時間や距離が妥当かは判定しない。
 */
export class DrivingLogEntity {
  readonly id
  readonly baseRevision
  readonly driverEmployeeId
  readonly vehicleId
  readonly duty
  readonly startedAt
  readonly endedAt
  readonly distanceKm
  readonly note
  readonly recordedOn
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.driverEmployeeId = props.driverEmployeeId
    this.vehicleId = props.vehicleId
    this.duty = props.duty
    this.startedAt = props.startedAt
    this.endedAt = props.endedAt
    this.distanceKm = props.distanceKm
    this.note = props.note
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: DrivingLogChangeValue): DrivingLogEntity {
    return new DrivingLogEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      driverEmployeeId: command.driver_employee_id,
      vehicleId: command.vehicle_id,
      duty: command.duty,
      startedAt: command.started_at,
      endedAt: command.ended_at,
      distanceKm: command.distance_km,
      note: command.note,
      recordedOn: command.recorded_on,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: DrivingLogChangeValue,
    context: RecordContext,
  ): DrivingLogEntity | ApplicationError {
    return DrivingLogEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: DrivingLogChangeValue,
    context: RecordContext,
  ): DrivingLogEntity | ApplicationError {
    return DrivingLogEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: DrivingLogChangeValue) {
    return sameJson(this, DrivingLogEntity.from(command))
  }

  private static advance(
    previous: DrivingLogEntity | null,
    command: DrivingLogChangeValue,
    context: RecordContext,
  ): DrivingLogEntity | ApplicationError {
    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("driving_log_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("driving_log_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("driving_log_voided")
    }

    if (previous && previous.driverEmployeeId !== command.driver_employee_id) {
      return new ConflictError("driving_log_driver_fixed")
    }

    if (command.recorded_on !== context.today) {
      return new ConflictError("driving_log_date_invalid")
    }

    if (Date.parse(command.ended_at) > context.now.getTime()) {
      return new ConflictError("driving_log_in_future")
    }

    return DrivingLogEntity.from(command)
  }
}
