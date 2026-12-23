import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import type { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import { sameJson } from "@open-base/core/lib/utils"

/** 版を記録する日と、確かめに使う記録。 */
type RecordContext = Readonly<{ today: string }>

/**
 * 労働者死傷病報告の期限の規則の版。`starts_on` は施行日で、記録していなければ null（要確認）。公開した版の値は変えず、
 * 改正は新しい版を足して前の版の `ends_on` を決める。
 */
type AccidentReportRuleVersion = Readonly<{
  id: string
  starts_on: string | null
  ends_on: string | null
  sources: readonly string[]
  reviewed: string
  /** この日数に満たない休業は四半期ごとにまとめて報告する。 */
  quarterly_below_days: number
  /** 四半期の最後の月の翌月の末日まで。 */
  quarterly_due: "end_of_next_month"
  /**
   * 報告そのものと控えの保存の期間。安衛則97条は期間を定めておらず、ほかの定めは確かめていない（要確認）。null は導入先が
   * 定める。
   */
  retention_years: number | null
}>

/**
 * 労働安全衛生規則97条。死亡か休業したときは遅滞なく（1項）、休業の日数が4日に満たないときは1月から3月、4月から6月、
 * 7月から9月、10月から12月の期間ごとに、最後の月の翌月末日までに（2項）報告する。どちらも電子情報処理組織を使う。
 */
const REPORT_RULE_VERSIONS: readonly AccidentReportRuleVersion[] = [
  {
    id: "2026-12-20",
    starts_on: null,
    ends_on: null,
    sources: ["https://laws.e-gov.go.jp/law/347M50002000032 第97条"],
    reviewed: "2026-12-20",
    quarterly_below_days: 4,
    quarterly_due: "end_of_next_month",
    retention_years: null,
  },
]

/**
 * 記録した結果と休業の日数から示す、労働者死傷病報告の出し方の目安。遅滞なく、四半期の期限の日、報告の対象にならない、
 * 日数が決まらず示せない、当てる規則が無い、のどれか。事業者が記録した結果と日数だけを使い、労働災害に当たるかや休業の
 * 日数の数え方は判定しない。出すかどうかは事業者が決める。
 */
type ReportDeadline =
  | Readonly<{ kind: "without_delay" }>
  | Readonly<{ kind: "quarterly"; year: number; quarter: number; due_on: string }>
  | Readonly<{ kind: "not_applicable" }>
  | Readonly<{ kind: "undetermined" }>
  | Readonly<{ kind: "no_rule" }>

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

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: AccidentChangeValue): AccidentEntity {
    return new AccidentEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      employeeId: command.employee_id,
      occurredAt: command.occurred_at,
      place: command.place,
      circumstances: command.circumstances,
      outcome: command.outcome,
      absenceDays: command.absence_days,
      document: command.document,
      recordedOn: command.recorded_on,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: AccidentChangeValue,
    context: RecordContext,
  ): AccidentEntity | ApplicationError {
    return AccidentEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(command: AccidentChangeValue, context: RecordContext): AccidentEntity | ApplicationError {
    return AccidentEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 発生の日。日時に書いた時差の日付のまま読む。 */
  get occurredOn() {
    return this.occurredAt.slice(0, 10)
  }

  /** 発生の日が属する四半期。 */
  get quarter() {
    return {
      year: Number(this.occurredOn.slice(0, 4)),
      quarter: Math.floor((Number(this.occurredOn.slice(5, 7)) - 1) / 3) + 1,
    }
  }

  /** 記録した結果と日数から示す、報告の出し方の目安。出すかは事業者が決める。 */
  get reportDue(): ReportDeadline {
    const rule = REPORT_RULE_VERSIONS.find(
      (version) =>
        (version.starts_on === null || version.starts_on <= this.occurredOn) &&
        (version.ends_on === null || this.occurredOn <= version.ends_on),
    )

    if (!rule) {
      return { kind: "no_rule" }
    }

    if (this.outcome === "no_absence") {
      return { kind: "not_applicable" }
    }

    if (this.outcome === "death") {
      return { kind: "without_delay" }
    }

    if (this.absenceDays === null) {
      return { kind: "undetermined" }
    }

    if (this.absenceDays >= rule.quarterly_below_days) {
      return { kind: "without_delay" }
    }

    // 四半期の最後の月の翌月の末日は、翌々月の0日。
    const due = new Date(Date.UTC(this.quarter.year, this.quarter.quarter * 3 + 1, 0))

    return {
      kind: "quarterly",
      year: this.quarter.year,
      quarter: this.quarter.quarter,
      due_on: due.toISOString().slice(0, 10),
    }
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: AccidentChangeValue) {
    return sameJson(this, AccidentEntity.from(command))
  }

  private static advance(
    previous: AccidentEntity | null,
    command: AccidentChangeValue,
    context: RecordContext,
  ): AccidentEntity | ApplicationError {
    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("accident_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("accident_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("accident_voided")
    }

    if (previous && previous.employeeId !== command.employee_id) {
      return new ConflictError("accident_employee_fixed")
    }

    if (command.recorded_on !== context.today) {
      return new ConflictError("accident_date_invalid")
    }

    if (command.occurred_at.slice(0, 10) > context.today) {
      return new ConflictError("accident_in_future")
    }

    return AccidentEntity.from(command)
  }
}
