import { shiftChange } from "@open-base/core/attendance/shift/lib/shift-constraints"

type Props = Readonly<{
  id: string
  expected_revision: number
  reason: string
  action:
    | "void"
    | "correct"
    | "close"
    | "withdraw"
    | "clock_in"
    | "break_start"
    | "break_end"
    | "clock_out"
    | "apply"
  application_number?: number | undefined
  correction?:
    | { starts_at: string; ends_at: string; breaks: { start: string; end: string }[] }
    | undefined
}>

export class ShiftChangeValue {
  readonly id
  readonly expected_revision
  readonly reason
  readonly action
  readonly application_number?
  readonly correction?

  constructor(props: Props) {
    const change = shiftChange.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.reason = change.reason
    this.action = change.action
    this.application_number = change.application_number
    this.correction = change.correction

    if (this.correction) {
      for (const item of this.correction.breaks) {
        Object.freeze(item)
      }

      Object.freeze(this.correction.breaks)
      Object.freeze(this.correction)
    }

    Object.freeze(this)
  }
}
