import { scheduleChange } from "@open-base/core/attendance/schedule/lib/schedule-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action: "cancel" | "apply" | "plan" | "overtime"
  starts_at: string
  ends_at: string
  application_number?: number | undefined
}>

export class ScheduleChangeValue {
  readonly id
  readonly expected_revision
  readonly reason
  readonly action
  readonly starts_at
  readonly ends_at
  readonly application_number?

  constructor(props: Props) {
    const change = scheduleChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.reason = change.reason
    this.action = change.action
    this.starts_at = change.starts_at
    this.ends_at = change.ends_at
    this.application_number = change.application_number
    Object.freeze(this)
  }
}
