import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  role: "manager" | "deputy"
  employeeId: string
  homeBase: string
  startsOn: string
  endsOn: string | null
  appointmentNotice: { notified_on: string; reference: string } | null
  dismissalNotice: { notified_on: string; reference: string } | null
  status: "designated" | "voided"
  reason: string | null
}>

/**
 * 安全運転管理者か副安全運転管理者の選任の版。最初の版は選任で理由を持たず、二つ目からの版は理由を持つ。役割、従業員、
 * 使用の本拠は変えず、取り消した選任には版を足さない。選任の日と届出の日は会社の今日より後にしない。解任の日は先の日でも
 * よい。要件を備えるか、選任が要る台数かは判定しない。
 */
export class DrivingManagerEntity {
  readonly id
  readonly baseRevision
  readonly role
  readonly employeeId
  readonly homeBase
  readonly startsOn
  readonly endsOn
  readonly appointmentNotice
  readonly dismissalNotice
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.role = props.role
    this.employeeId = props.employeeId
    this.homeBase = props.homeBase
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.appointmentNotice = props.appointmentNotice
    this.dismissalNotice = props.dismissalNotice
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: DrivingManagerChangeValue | null,
    input: DrivingManagerChangeValue,
    context: Readonly<{ today: string }>,
  ): DrivingManagerEntity | ApplicationError {
    const next = new DrivingManagerChangeValue(input)

    if (!previous && (next.status !== "designated" || next.reason !== null)) {
      return new ConflictError("driving_manager_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("driving_manager_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("driving_manager_voided")
    }

    if (
      previous &&
      (previous.role !== next.role ||
        previous.employee_id !== next.employee_id ||
        previous.home_base !== next.home_base)
    ) {
      return new ConflictError("driving_manager_fixed")
    }

    const notices = [next.appointment_notice, next.dismissal_notice].flatMap((notice) =>
      notice ? [notice.notified_on] : [],
    )

    if (next.starts_on > context.today || notices.some((day) => day > context.today)) {
      return new ConflictError("driving_manager_in_future")
    }

    return new DrivingManagerEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      role: next.role,
      employeeId: next.employee_id,
      homeBase: next.home_base,
      startsOn: next.starts_on,
      endsOn: next.ends_on,
      appointmentNotice: next.appointment_notice,
      dismissalNotice: next.dismissal_notice,
      status: next.status,
      reason: next.reason,
    })
  }
}
