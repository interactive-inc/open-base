import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import type { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"
import type { AccidentReportChangeValue } from "@open-base/core/safety/accident/domain/values/accident-report-change.value"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string; accidents: ReadonlyArray<AccidentEntity> }>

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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: AccidentReportChangeValue): AccidentReportEntity {
    return new AccidentReportEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      kind: command.kind,
      accidentIds: command.accident_ids,
      quarter: command.quarter,
      submittedOn: command.submitted_on,
      reference: command.reference,
      document: command.document,
      recordedOn: command.recorded_on,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: AccidentReportChangeValue,
    context: RecordContext,
  ): AccidentReportEntity | ApplicationError {
    return AccidentReportEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: AccidentReportChangeValue,
    context: RecordContext,
  ): AccidentReportEntity | ApplicationError {
    return AccidentReportEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: AccidentReportChangeValue) {
    return sameJson(this, AccidentReportEntity.from(command))
  }

  private static advance(
    previous: AccidentReportEntity | null,
    command: AccidentReportChangeValue,
    context: RecordContext,
  ): AccidentReportEntity | ApplicationError {
    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("accident_report_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("accident_report_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("accident_report_voided")
    }

    if (
      previous &&
      (previous.kind !== command.kind ||
        JSON.stringify(previous.accidentIds) !== JSON.stringify(command.accident_ids) ||
        JSON.stringify(previous.quarter) !== JSON.stringify(command.quarter))
    ) {
      return new ConflictError("accident_report_content_fixed")
    }

    const accidents = new Map(context.accidents.map((accident) => [accident.id, accident]))
    const referenced = command.accident_ids.map((accidentId) => accidents.get(accidentId))

    if (referenced.some((accident) => !accident || (!previous && accident.status !== "recorded"))) {
      return new NotFoundError("accident_not_found")
    }

    if (command.quarter) {
      const year = command.quarter.year
      const quarter = command.quarter.quarter

      if (
        referenced.some((accident) => {
          return accident?.quarter.year !== year || accident.quarter.quarter !== quarter
        })
      ) {
        return new ConflictError("accident_report_quarter_mismatch")
      }
    }

    if (command.recorded_on !== context.today) {
      return new ConflictError("accident_report_date_invalid")
    }

    if (command.submitted_on > context.today) {
      return new ConflictError("accident_report_in_future")
    }

    if (referenced.some((accident) => accident && accident.occurredOn > command.submitted_on)) {
      return new ConflictError("accident_report_date_invalid")
    }

    return AccidentReportEntity.from(command)
  }
}
