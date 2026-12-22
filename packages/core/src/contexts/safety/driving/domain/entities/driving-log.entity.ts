import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  driverEmployeeId: string
  vehicleId: string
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
    this.startedAt = props.startedAt
    this.endedAt = props.endedAt
    this.distanceKm = props.distanceKm
    this.note = props.note
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: DrivingLogChangeValue | null,
    input: DrivingLogChangeValue,
    context: Readonly<{ today: string; now: Date }>,
  ): DrivingLogEntity | ApplicationError {
    const next = new DrivingLogChangeValue(input)

    if (!previous && (next.status !== "recorded" || next.reason !== null)) {
      return new ConflictError("driving_log_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("driving_log_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("driving_log_voided")
    }

    if (previous && previous.driver_employee_id !== next.driver_employee_id) {
      return new ConflictError("driving_log_driver_fixed")
    }

    if (next.recorded_on !== context.today) {
      return new ConflictError("driving_log_date_invalid")
    }

    if (Date.parse(next.ended_at) > context.now.getTime()) {
      return new ConflictError("driving_log_in_future")
    }

    return new DrivingLogEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      driverEmployeeId: next.driver_employee_id,
      vehicleId: next.vehicle_id,
      startedAt: next.started_at,
      endedAt: next.ended_at,
      distanceKm: next.distance_km,
      note: next.note,
      recordedOn: next.recorded_on,
      status: next.status,
      reason: next.reason,
    })
  }
}
