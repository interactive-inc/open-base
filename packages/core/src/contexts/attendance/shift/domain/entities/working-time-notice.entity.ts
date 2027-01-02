import { sameJson } from "@open-base/core/lib/utils"

type Delivery = Readonly<{ at: string; evidence_id: string }> | null

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  month: string
  shifts: ReadonlyArray<Readonly<{ id: string; revision: number }>>
  employee_notice: Readonly<{
    at: string
    evidence_id: string
    channel: "electronic" | "paper" | "in_person" | "other"
    outcome: "delivered" | "failed" | "unknown"
    health_excess_ms: number
  }> | null
  physician_provision: Delivery
  status: "recorded" | "voided"
  reason: "calculated" | "delivery" | "correction" | "cancelled"
  calculation: Readonly<{
    calculated_at: string
    employee_revision: number
    person_id: string
    person_revision: number
    organization_revision: number
    worked_ms: number
    calendar_days: number
    health_excess_ms: number
    health_over_80h: boolean
    rule: "calendar_month_40h_week_v1"
  }>
}>

/** 実働の算定と時間数を伝えた事実。面接指導や所見を含めない。 */
export class WorkingTimeNoticeEntity {
  readonly id
  readonly expected_revision
  readonly employee_id
  readonly month
  readonly shifts
  readonly employee_notice
  readonly physician_provision
  readonly status
  readonly reason
  readonly calculation

  constructor(props: Props) {
    this.id = props.id
    this.expected_revision = props.expected_revision
    this.employee_id = props.employee_id
    this.month = props.month
    this.shifts = props.shifts
    this.employee_notice = props.employee_notice
    this.physician_provision = props.physician_provision
    this.status = props.status
    this.reason = props.reason
    this.calculation = props.calculation
    Object.freeze(this)
  }

  follows(previous: WorkingTimeNoticeEntity | null, now: string) {
    if (!previous) {
      return (
        this.status === "recorded" &&
        this.reason === "calculated" &&
        !this.employee_notice &&
        !this.physician_provision
      )
    }

    if (
      previous.status === "voided" ||
      previous.employee_id !== this.employee_id ||
      previous.month !== this.month ||
      !sameJson(previous.shifts, this.shifts)
    ) {
      return false
    }

    const employeeChanged = !sameJson(previous.employee_notice, this.employee_notice)
    const physicianChanged = !sameJson(previous.physician_provision, this.physician_provision)

    if (this.status === "voided") {
      return this.reason === "cancelled" && !employeeChanged && !physicianChanged
    }

    if (
      this.employee_notice &&
      this.employee_notice.health_excess_ms !== this.calculation.health_excess_ms
    ) {
      return false
    }

    if (!employeeChanged && !physicianChanged) {
      return false
    }

    if (
      this.reason !== "correction" &&
      (this.reason !== "delivery" ||
        (employeeChanged &&
          previous.employee_notice &&
          (previous.employee_notice.outcome === "delivered" ||
            !this.employee_notice ||
            this.employee_notice.at < previous.employee_notice.at ||
            this.employee_notice.evidence_id === previous.employee_notice.evidence_id)) ||
        (physicianChanged && previous.physician_provision))
    ) {
      return false
    }

    return [this.employee_notice, this.physician_provision].every(
      (delivery) =>
        !delivery || (delivery.at >= this.calculation.calculated_at && delivery.at <= now),
    )
  }
}
