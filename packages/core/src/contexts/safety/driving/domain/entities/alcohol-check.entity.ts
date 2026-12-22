import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"

type AlcoholCheckObservation = {
  method: "other" | "in_person" | "video" | "voice"
  note: string | null
}
type AlcoholCheckDetector = { detector_id: string; result: "present" | "absent" } | null

type Props = Readonly<{
  id: string
  baseRevision: number
  phase: "before" | "after"
  driverEmployeeId: string
  checkerEmployeeId: string
  vehicleId: string
  checkedAt: string
  observation: AlcoholCheckObservation
  detector: AlcoholCheckDetector
  instruction: string | null
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 酒気帯びの有無の確認の版。最初の版は理由を持たず、二つ目からの版は理由を持つ。段階と運転者は変えず、取り消した記録には
 * 版を足さない。確認の日時は今より後にせず、版を記録した日は今日。検知器を用いたときは、その検知器が台帳にあること。
 * 検知器の結果から運転してよいかは判定せず、確認した人が運転者と同じでも拒まない。
 */
export class AlcoholCheckEntity {
  readonly id
  readonly baseRevision
  readonly phase
  readonly driverEmployeeId
  readonly checkerEmployeeId
  readonly vehicleId
  readonly checkedAt
  readonly observation
  readonly detector
  readonly instruction
  readonly recordedOn
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.phase = props.phase
    this.driverEmployeeId = props.driverEmployeeId
    this.checkerEmployeeId = props.checkerEmployeeId
    this.vehicleId = props.vehicleId
    this.checkedAt = props.checkedAt
    this.observation = props.observation
    this.detector = props.detector
    this.instruction = props.instruction
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: AlcoholCheckChangeValue | null,
    input: AlcoholCheckChangeValue,
    context: Readonly<{ today: string; now: Date; detector: AlcoholDetectorChangeValue | null }>,
  ): AlcoholCheckEntity | ApplicationError {
    const next = new AlcoholCheckChangeValue(input)

    if (!previous && (next.status !== "recorded" || next.reason !== null)) {
      return new ConflictError("alcohol_check_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("alcohol_check_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("alcohol_check_voided")
    }

    if (
      previous &&
      (previous.phase !== next.phase || previous.driver_employee_id !== next.driver_employee_id)
    ) {
      return new ConflictError("alcohol_check_fixed")
    }

    if (next.recorded_on !== context.today) {
      return new ConflictError("alcohol_check_date_invalid")
    }

    if (Date.parse(next.checked_at) > context.now.getTime()) {
      return new ConflictError("alcohol_check_in_future")
    }

    if (next.detector && context.detector?.id !== next.detector.detector_id) {
      return new NotFoundError("alcohol_detector_not_found")
    }

    return new AlcoholCheckEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      phase: next.phase,
      driverEmployeeId: next.driver_employee_id,
      checkerEmployeeId: next.checker_employee_id,
      vehicleId: next.vehicle_id,
      checkedAt: next.checked_at,
      observation: next.observation,
      detector: next.detector,
      instruction: next.instruction,
      recordedOn: next.recorded_on,
      status: next.status,
      reason: next.reason,
    })
  }
}
