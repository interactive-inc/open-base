import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import { AccidentReportChangeValue } from "@open-base/core/safety/accident/domain/values/accident-report-change.value"
import { AccidentReportDue } from "@open-base/core/safety/accident/lib/accident-report-due"

type Props = Readonly<{
  id: string
  baseRevision: number
  kind: "without_delay" | "quarterly"
  accidentIds: string[]
  quarter: { year: number; quarter: number } | null
  submittedOn: string
  reference: string
  document: { attachment_id: string; sha256: string } | null
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
}>

/**
 * 労働者死傷病報告を出した記録の版。区分と指す災害は最初の版から変えない。最初の版が指す災害は取り消していない記録で、四半期の
 * 報告はその四半期に起きた災害だけを指す。出した日は会社の今日より後にせず、災害の発生より前にしない。取り消した記録には
 * 版を足さない。報告の要否と出し方が法令に合うかは判定しない。
 */
export class AccidentReportEntity {
  readonly id
  readonly baseRevision
  readonly kind
  readonly accidentIds
  readonly quarter
  readonly submittedOn
  readonly reference
  readonly document
  readonly recordedOn
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.kind = props.kind
    this.accidentIds = props.accidentIds
    this.quarter = props.quarter
    this.submittedOn = props.submittedOn
    this.reference = props.reference
    this.document = props.document
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: AccidentReportChangeValue | null,
    input: AccidentReportChangeValue,
    context: Readonly<{ today: string; accidents: ReadonlyArray<AccidentChangeValue> }>,
  ): AccidentReportEntity | ApplicationError {
    const next = new AccidentReportChangeValue(input)

    if (!previous && (next.status !== "recorded" || next.reason !== null)) {
      return new ConflictError("accident_report_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("accident_report_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("accident_report_voided")
    }

    if (
      previous &&
      (previous.kind !== next.kind ||
        JSON.stringify(previous.accident_ids) !== JSON.stringify(next.accident_ids) ||
        JSON.stringify(previous.quarter) !== JSON.stringify(next.quarter))
    ) {
      return new ConflictError("accident_report_content_fixed")
    }

    const accidents = new Map(context.accidents.map((accident) => [accident.id, accident]))
    const referenced = next.accident_ids.map((accidentId) => accidents.get(accidentId))

    if (referenced.some((accident) => !accident || (!previous && accident.status !== "recorded"))) {
      return new NotFoundError("accident_not_found")
    }

    if (next.quarter) {
      const year = next.quarter.year
      const quarter = next.quarter.quarter

      if (
        referenced.some((accident) => {
          const of = AccidentReportDue.accidentQuarterOf(accident!)

          return of.year !== year || of.quarter !== quarter
        })
      ) {
        return new ConflictError("accident_report_quarter_mismatch")
      }
    }

    if (next.recorded_on !== context.today) {
      return new ConflictError("accident_report_date_invalid")
    }

    if (next.submitted_on > context.today) {
      return new ConflictError("accident_report_in_future")
    }

    if (
      referenced.some(
        (accident) => AccidentReportDue.accidentOccurredOn(accident!) > next.submitted_on,
      )
    ) {
      return new ConflictError("accident_report_date_invalid")
    }

    return new AccidentReportEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      kind: next.kind,
      accidentIds: next.accident_ids,
      quarter: next.quarter,
      submittedOn: next.submitted_on,
      reference: next.reference,
      document: next.document,
      recordedOn: next.recorded_on,
      status: next.status,
      reason: next.reason,
    })
  }
}
