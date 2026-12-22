import { leaveChange } from "@open-base/core/attendance/leave/lib/leave-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action: "correct" | "cancel" | "notify" | "reschedule" | "take"
  starts_at: string
  ends_at: string
  category: "other" | "annual" | "special"
  reference?: string | undefined
}>

export class LeaveChangeValue {
  readonly id
  readonly expected_revision
  readonly reason
  readonly action
  readonly starts_at
  readonly ends_at
  readonly category
  readonly reference?

  constructor(props: Props) {
    const change = leaveChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.reason = change.reason
    this.action = change.action
    this.starts_at = change.starts_at
    this.ends_at = change.ends_at
    this.category = change.category
    this.reference = change.reference
    Object.freeze(this)
  }
}
