import {
  drivingLogSchema,
  type DrivingLog,
} from "@open-base/core/safety/driving/domain/driving-command"

export type DrivingLogFailure =
  | "driving_log_first_revision_invalid"
  | "driving_log_reason_required"
  | "driving_log_voided"
  | "driving_log_driver_fixed"
  | "driving_log_in_future"
  | "driving_log_date_invalid"

/**
 * 運転の日誌の一件の版。最初の版は理由を持たず、二つ目からの版は理由を持つ。運転者は変えず、取り消した記録には版を足さない。
 * 運転を終えた日時は今より後にせず、版を記録した日は今日。運転の時間や距離が妥当かは判定しない。
 */
export class DrivingLogEntity {
  private constructor(readonly snapshot: Readonly<DrivingLog>) {
    Object.freeze(this)
  }

  static change(
    previous: DrivingLog | null,
    input: DrivingLog,
    context: Readonly<{ today: string; now: Date }>,
  ): DrivingLogEntity | DrivingLogFailure {
    const next = Object.freeze(drivingLogSchema.parse(input))
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "driving_log_first_revision_invalid"
    if (previous && next.reason === null) return "driving_log_reason_required"
    if (previous?.status === "voided") return "driving_log_voided"
    if (previous && previous.driver_employee_id !== next.driver_employee_id)
      return "driving_log_driver_fixed"
    if (next.recorded_on !== context.today) return "driving_log_date_invalid"
    if (Date.parse(next.ended_at) > context.now.getTime()) return "driving_log_in_future"
    return new DrivingLogEntity(next)
  }
}
