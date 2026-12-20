import {
  drivingManagerSchema,
  type DrivingManager,
} from "@open-base/core/safety/driving/domain/driving-command"

export type DrivingManagerFailure =
  | "driving_manager_first_revision_invalid"
  | "driving_manager_reason_required"
  | "driving_manager_voided"
  | "driving_manager_fixed"
  | "driving_manager_in_future"

/**
 * 安全運転管理者か副安全運転管理者の選任の版。最初の版は選任で理由を持たず、二つ目からの版は理由を持つ。役割、従業員、
 * 使用の本拠は変えず、取り消した選任には版を足さない。選任の日と届出の日は会社の今日より後にしない。解任の日は先の日でも
 * よい。要件を備えるか、選任が要る台数かは判定しない。
 */
export class DrivingManagerEntity {
  private constructor(readonly snapshot: Readonly<DrivingManager>) {
    Object.freeze(this)
  }

  static change(
    previous: DrivingManager | null,
    input: DrivingManager,
    context: Readonly<{ today: string }>,
  ): DrivingManagerEntity | DrivingManagerFailure {
    const next = Object.freeze(drivingManagerSchema.parse(input))
    if (!previous && (next.status !== "designated" || next.reason !== null))
      return "driving_manager_first_revision_invalid"
    if (previous && next.reason === null) return "driving_manager_reason_required"
    if (previous?.status === "voided") return "driving_manager_voided"
    if (
      previous &&
      (previous.role !== next.role ||
        previous.employee_id !== next.employee_id ||
        previous.home_base !== next.home_base)
    )
      return "driving_manager_fixed"
    const notices = [next.appointment_notice, next.dismissal_notice].flatMap((notice) =>
      notice ? [notice.notified_on] : [],
    )
    if (next.starts_on > context.today || notices.some((day) => day > context.today))
      return "driving_manager_in_future"
    return new DrivingManagerEntity(next)
  }
}
