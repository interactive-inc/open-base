import {
  accidentSchema,
  type Accident,
} from "@open-base/core/safety/accident/domain/accident-command"
import { accidentOccurredOn } from "@open-base/core/safety/accident/domain/values/accident-report-due.value"

export type AccidentFailure =
  | "accident_first_revision_invalid"
  | "accident_reason_required"
  | "accident_voided"
  | "accident_employee_fixed"
  | "accident_in_future"
  | "accident_date_invalid"

/**
 * 労働災害の記録の版。被災した従業員は最初の版から変えず、二つ目からの版は理由を持つ。発生の日は会社の今日より後にせず、
 * 版を記録した日は今日。取り消した記録には版を足さない。
 */
export class AccidentEntity {
  private constructor(readonly snapshot: Readonly<Accident>) {
    Object.freeze(this)
  }

  static change(
    previous: Accident | null,
    input: Accident,
    context: Readonly<{ today: string }>,
  ): AccidentEntity | AccidentFailure {
    const next = Object.freeze(accidentSchema.parse(input))
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "accident_first_revision_invalid"
    if (previous && next.reason === null) return "accident_reason_required"
    if (previous?.status === "voided") return "accident_voided"
    if (previous && previous.employee_id !== next.employee_id) return "accident_employee_fixed"
    if (next.recorded_on !== context.today) return "accident_date_invalid"
    if (accidentOccurredOn(next) > context.today) return "accident_in_future"
    return new AccidentEntity(next)
  }
}
