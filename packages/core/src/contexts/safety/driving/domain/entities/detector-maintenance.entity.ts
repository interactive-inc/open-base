import { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"
import type { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"

export type DetectorMaintenanceFailure =
  | "detector_maintenance_first_revision_invalid"
  | "detector_maintenance_reason_required"
  | "detector_maintenance_voided"
  | "detector_maintenance_detector_fixed"
  | "detector_maintenance_in_future"
  | "detector_maintenance_date_invalid"
  | "alcohol_detector_not_found"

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

  static change(
    previous: DetectorMaintenanceChangeValue | null,
    input: DetectorMaintenanceChangeValue,
    context: Readonly<{ today: string; detector: AlcoholDetectorChangeValue | null }>,
  ): DetectorMaintenanceEntity | DetectorMaintenanceFailure {
    const next = new DetectorMaintenanceChangeValue(input)
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "detector_maintenance_first_revision_invalid"
    if (previous && next.reason === null) return "detector_maintenance_reason_required"
    if (previous?.status === "voided") return "detector_maintenance_voided"
    if (previous && previous.detector_id !== next.detector_id)
      return "detector_maintenance_detector_fixed"
    if (context.detector?.id !== next.detector_id) return "alcohol_detector_not_found"
    if (next.recorded_on !== context.today) return "detector_maintenance_date_invalid"
    if (next.performed_on > context.today) return "detector_maintenance_in_future"
    return new DetectorMaintenanceEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      detectorId: next.detector_id,
      performedOn: next.performed_on,
      performerEmployeeId: next.performer_employee_id,
      kind: next.kind,
      result: next.result,
      note: next.note,
      recordedOn: next.recorded_on,
      status: next.status,
      reason: next.reason,
    })
  }
}
