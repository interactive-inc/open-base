import {
  accidentReportSchema,
  type Accident,
  type AccidentReport,
} from "@open-base/core/safety/accident/domain/accident-command"
import {
  accidentOccurredOn,
  accidentQuarterOf,
} from "@open-base/core/safety/accident/domain/values/accident-report-due.value"

export type AccidentReportFailure =
  | "accident_report_first_revision_invalid"
  | "accident_report_reason_required"
  | "accident_report_voided"
  | "accident_report_content_fixed"
  | "accident_not_found"
  | "accident_report_quarter_mismatch"
  | "accident_report_in_future"
  | "accident_report_date_invalid"

/**
 * 労働者死傷病報告を出した記録の版。区分と指す災害は最初の版から変えない。最初の版が指す災害は取り消していない記録で、四半期の
 * 報告はその四半期に起きた災害だけを指す。出した日は会社の今日より後にせず、災害の発生より前にしない。取り消した記録には
 * 版を足さない。報告の要否と出し方が法令に合うかは判定しない。
 */
export class AccidentReportEntity {
  private constructor(readonly snapshot: Readonly<AccidentReport>) {
    Object.freeze(this)
  }

  static change(
    previous: AccidentReport | null,
    input: AccidentReport,
    context: Readonly<{ today: string; accidents: ReadonlyArray<Accident> }>,
  ): AccidentReportEntity | AccidentReportFailure {
    const next = Object.freeze(accidentReportSchema.parse(input))
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "accident_report_first_revision_invalid"
    if (previous && next.reason === null) return "accident_report_reason_required"
    if (previous?.status === "voided") return "accident_report_voided"
    if (
      previous &&
      (previous.kind !== next.kind ||
        JSON.stringify(previous.accident_ids) !== JSON.stringify(next.accident_ids) ||
        JSON.stringify(previous.quarter) !== JSON.stringify(next.quarter))
    )
      return "accident_report_content_fixed"
    const accidents = new Map(context.accidents.map((accident) => [accident.id, accident]))
    const referenced = next.accident_ids.map((accidentId) => accidents.get(accidentId))
    if (referenced.some((accident) => !accident || (!previous && accident.status !== "recorded")))
      return "accident_not_found"
    if (next.quarter) {
      const { year, quarter } = next.quarter
      if (
        referenced.some((accident) => {
          const of = accidentQuarterOf(accident!)
          return of.year !== year || of.quarter !== quarter
        })
      )
        return "accident_report_quarter_mismatch"
    }
    if (next.recorded_on !== context.today) return "accident_report_date_invalid"
    if (next.submitted_on > context.today) return "accident_report_in_future"
    if (referenced.some((accident) => accidentOccurredOn(accident!) > next.submitted_on))
      return "accident_report_date_invalid"
    return new AccidentReportEntity(next)
  }
}
