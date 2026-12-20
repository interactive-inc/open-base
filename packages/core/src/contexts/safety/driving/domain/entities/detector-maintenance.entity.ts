import {
  detectorMaintenanceSchema,
  type AlcoholDetector,
  type DetectorMaintenance,
} from "@open-base/core/safety/driving/domain/driving-command"

export type DetectorMaintenanceFailure =
  | "detector_maintenance_first_revision_invalid"
  | "detector_maintenance_reason_required"
  | "detector_maintenance_voided"
  | "detector_maintenance_detector_fixed"
  | "detector_maintenance_in_future"
  | "detector_maintenance_date_invalid"
  | "alcohol_detector_not_found"

/**
 * 検知器の点検と手入れの版。最初の版は台帳にある検知器を指し、理由を持たない。二つ目からの版は理由を持つ。検知器は変えず、
 * 取り消した記録には版を足さない。行った日は今日より後にせず、版を記録した日は今日。検知器が有効に保たれているかは判定しない。
 */
export class DetectorMaintenanceEntity {
  private constructor(readonly snapshot: Readonly<DetectorMaintenance>) {
    Object.freeze(this)
  }

  static change(
    previous: DetectorMaintenance | null,
    input: DetectorMaintenance,
    context: Readonly<{ today: string; detector: AlcoholDetector | null }>,
  ): DetectorMaintenanceEntity | DetectorMaintenanceFailure {
    const next = Object.freeze(detectorMaintenanceSchema.parse(input))
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "detector_maintenance_first_revision_invalid"
    if (previous && next.reason === null) return "detector_maintenance_reason_required"
    if (previous?.status === "voided") return "detector_maintenance_voided"
    if (previous && previous.detector_id !== next.detector_id)
      return "detector_maintenance_detector_fixed"
    if (context.detector?.id !== next.detector_id) return "alcohol_detector_not_found"
    if (next.recorded_on !== context.today) return "detector_maintenance_date_invalid"
    if (next.performed_on > context.today) return "detector_maintenance_in_future"
    return new DetectorMaintenanceEntity(next)
  }
}
