import {
  alcoholCheckSchema,
  type AlcoholCheck,
  type AlcoholDetector,
} from "@open-base/core/safety/driving/domain/driving-command"

export type AlcoholCheckFailure =
  | "alcohol_check_first_revision_invalid"
  | "alcohol_check_reason_required"
  | "alcohol_check_voided"
  | "alcohol_check_fixed"
  | "alcohol_check_in_future"
  | "alcohol_check_date_invalid"
  | "alcohol_detector_not_found"

/**
 * 酒気帯びの有無の確認の版。最初の版は理由を持たず、二つ目からの版は理由を持つ。段階と運転者は変えず、取り消した記録には
 * 版を足さない。確認の日時は今より後にせず、版を記録した日は今日。検知器を用いたときは、その検知器が台帳にあること。
 * 検知器の結果から運転してよいかは判定せず、確認した人が運転者と同じでも拒まない。
 */
export class AlcoholCheckEntity {
  private constructor(readonly snapshot: Readonly<AlcoholCheck>) {
    Object.freeze(this)
  }

  static change(
    previous: AlcoholCheck | null,
    input: AlcoholCheck,
    context: Readonly<{ today: string; now: Date; detector: AlcoholDetector | null }>,
  ): AlcoholCheckEntity | AlcoholCheckFailure {
    const next = Object.freeze(alcoholCheckSchema.parse(input))
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "alcohol_check_first_revision_invalid"
    if (previous && next.reason === null) return "alcohol_check_reason_required"
    if (previous?.status === "voided") return "alcohol_check_voided"
    if (
      previous &&
      (previous.phase !== next.phase || previous.driver_employee_id !== next.driver_employee_id)
    )
      return "alcohol_check_fixed"
    if (next.recorded_on !== context.today) return "alcohol_check_date_invalid"
    if (Date.parse(next.checked_at) > context.now.getTime()) return "alcohol_check_in_future"
    if (next.detector && context.detector?.id !== next.detector.detector_id)
      return "alcohol_detector_not_found"
    return new AlcoholCheckEntity(next)
  }
}
