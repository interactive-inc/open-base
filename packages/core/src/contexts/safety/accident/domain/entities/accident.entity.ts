import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import { AccidentReportDue } from "@open-base/core/safety/accident/lib/reporting/accident-report-due"

type Props = Readonly<{
  id: string
  baseRevision: number
  employeeId: string
  occurredAt: string
  place: string
  circumstances: string
  outcome: "death" | "absence" | "no_absence"
  absenceDays: number | null
  document: { attachment_id: string; sha256: string } | null
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 労働災害の記録の版。被災した従業員は最初の版から変えず、二つ目からの版は理由を持つ。発生の日は会社の今日より後にせず、
 * 版を記録した日は今日。取り消した記録には版を足さない。
 */
export class AccidentEntity {
  readonly id
  readonly baseRevision
  readonly employeeId
  readonly occurredAt
  readonly place
  readonly circumstances
  readonly outcome
  readonly absenceDays
  readonly document
  readonly recordedOn
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.employeeId = props.employeeId
    this.occurredAt = props.occurredAt
    this.place = props.place
    this.circumstances = props.circumstances
    this.outcome = props.outcome
    this.absenceDays = props.absenceDays
    this.document = props.document
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: AccidentChangeValue | null,
    input: AccidentChangeValue,
    context: Readonly<{ today: string }>,
  ): AccidentEntity | ApplicationError {
    const next = new AccidentChangeValue(input)

    if (!previous && (next.status !== "recorded" || next.reason !== null)) {
      return new ConflictError("accident_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("accident_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("accident_voided")
    }

    if (previous && previous.employee_id !== next.employee_id) {
      return new ConflictError("accident_employee_fixed")
    }

    if (next.recorded_on !== context.today) {
      return new ConflictError("accident_date_invalid")
    }

    if (AccidentReportDue.accidentOccurredOn(next) > context.today) {
      return new ConflictError("accident_in_future")
    }

    return new AccidentEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      employeeId: next.employee_id,
      occurredAt: next.occurred_at,
      place: next.place,
      circumstances: next.circumstances,
      outcome: next.outcome,
      absenceDays: next.absence_days,
      document: next.document,
      recordedOn: next.recorded_on,
      status: next.status,
      reason: next.reason,
    })
  }
}
