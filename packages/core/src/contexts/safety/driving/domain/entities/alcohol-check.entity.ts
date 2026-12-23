import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import type { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string; now: Date; detector: AlcoholDetectorEntity | null }>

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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: AlcoholCheckChangeValue): AlcoholCheckEntity {
    return new AlcoholCheckEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      phase: command.phase,
      driverEmployeeId: command.driver_employee_id,
      checkerEmployeeId: command.checker_employee_id,
      vehicleId: command.vehicle_id,
      checkedAt: command.checked_at,
      observation: command.observation,
      detector: command.detector,
      instruction: command.instruction,
      recordedOn: command.recorded_on,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: AlcoholCheckChangeValue,
    context: RecordContext,
  ): AlcoholCheckEntity | ApplicationError {
    return AlcoholCheckEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: AlcoholCheckChangeValue,
    context: RecordContext,
  ): AlcoholCheckEntity | ApplicationError {
    return AlcoholCheckEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: AlcoholCheckChangeValue) {
    return sameJson(this, AlcoholCheckEntity.from(command))
  }

  private static advance(
    previous: AlcoholCheckEntity | null,
    command: AlcoholCheckChangeValue,
    context: RecordContext,
  ): AlcoholCheckEntity | ApplicationError {
    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("alcohol_check_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("alcohol_check_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("alcohol_check_voided")
    }

    if (
      previous &&
      (previous.phase !== command.phase || previous.driverEmployeeId !== command.driver_employee_id)
    ) {
      return new ConflictError("alcohol_check_fixed")
    }

    if (command.recorded_on !== context.today) {
      return new ConflictError("alcohol_check_date_invalid")
    }

    if (Date.parse(command.checked_at) > context.now.getTime()) {
      return new ConflictError("alcohol_check_in_future")
    }

    if (command.detector && context.detector?.id !== command.detector.detector_id) {
      return new NotFoundError("alcohol_detector_not_found")
    }

    return AlcoholCheckEntity.from(command)
  }
}
