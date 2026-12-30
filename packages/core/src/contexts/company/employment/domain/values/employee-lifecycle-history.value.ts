type Props = Readonly<{ businessDate: string }>

/** 人事発令の履歴。発令の効力を判定する日は、会社の営業日を使う。 */
export class EmployeeLifecycleHistoryValue {
  /** 訂正で置き直せる発令。履歴の初期状態、雇用の改訂と訂正自体は含めない。 */
  static readonly replacementKinds = Object.freeze([
    "hire",
    "rehire",
    "primary_assignment_started",
    "transferred",
    "concurrent_assignment_started",
    "assignment_ended",
    "position_changed",
    "manager_changed",
    "department_responsibility_started",
    "department_responsibility_ended",
    "leave_started",
    "returned",
    "retired",
  ] as const)

  static readonly kinds = Object.freeze([
    ...EmployeeLifecycleHistoryValue.replacementKinds,
    "corrected",
    "initial_state",
    "employment_revised",
  ] as const)

  private readonly businessDate: string

  constructor(props: Props) {
    this.businessDate = props.businessDate
    Object.freeze(this)
  }

  /** 訂正の記録と訂正済みの発令は日付より優先する。発令日は当日から確定。 */
  displayStatus(
    event: Readonly<{ kind: string; eventOn: string }>,
    corrected: boolean,
  ): "correction" | "corrected" | "scheduled" | "confirmed" {
    if (event.kind === "corrected") {
      return "correction"
    }

    if (corrected) {
      return "corrected"
    }

    return event.eventOn > this.businessDate ? "scheduled" : "confirmed"
  }
}
