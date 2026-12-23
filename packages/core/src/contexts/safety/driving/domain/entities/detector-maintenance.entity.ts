import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"
import type { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string; detector: AlcoholDetectorEntity | null }>

type Props = Readonly<{
  id: string
  baseRevision: number
  detectorId: string
  performedOn: string
  performerEmployeeId: string
  kind: "other" | "operation_check" | "negative_check" | "positive_check" | "repair" | "replacement"
  result: "working" | "not_working"
  note: string | null
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 検知器の点検と手入れの版。最初の版は台帳にある検知器を指し、理由を持たない。二つ目からの版は理由を持つ。検知器は変えず、
 * 取り消した記録には版を足さない。行った日は今日より後にせず、版を記録した日は今日。検知器が有効に保たれているかは判定しない。
 */
export class DetectorMaintenanceEntity {
  readonly id
  readonly baseRevision
  readonly detectorId
  readonly performedOn
  readonly performerEmployeeId
  readonly kind
  readonly result
  readonly note
  readonly recordedOn
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.detectorId = props.detectorId
    this.performedOn = props.performedOn
    this.performerEmployeeId = props.performerEmployeeId
    this.kind = props.kind
    this.result = props.result
    this.note = props.note
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: DetectorMaintenanceChangeValue): DetectorMaintenanceEntity {
    return new DetectorMaintenanceEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      detectorId: command.detector_id,
      performedOn: command.performed_on,
      performerEmployeeId: command.performer_employee_id,
      kind: command.kind,
      result: command.result,
      note: command.note,
      recordedOn: command.recorded_on,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: DetectorMaintenanceChangeValue,
    context: RecordContext,
  ): DetectorMaintenanceEntity | ApplicationError {
    return DetectorMaintenanceEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: DetectorMaintenanceChangeValue,
    context: RecordContext,
  ): DetectorMaintenanceEntity | ApplicationError {
    return DetectorMaintenanceEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: DetectorMaintenanceChangeValue) {
    return sameJson(this, DetectorMaintenanceEntity.from(command))
  }

  private static advance(
    previous: DetectorMaintenanceEntity | null,
    command: DetectorMaintenanceChangeValue,
    context: RecordContext,
  ): DetectorMaintenanceEntity | ApplicationError {
    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("detector_maintenance_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("detector_maintenance_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("detector_maintenance_voided")
    }

    if (previous && previous.detectorId !== command.detector_id) {
      return new ConflictError("detector_maintenance_detector_fixed")
    }

    if (context.detector?.id !== command.detector_id) {
      return new NotFoundError("alcohol_detector_not_found")
    }

    if (command.recorded_on !== context.today) {
      return new ConflictError("detector_maintenance_date_invalid")
    }

    if (command.performed_on > context.today) {
      return new ConflictError("detector_maintenance_in_future")
    }

    return DetectorMaintenanceEntity.from(command)
  }
}
