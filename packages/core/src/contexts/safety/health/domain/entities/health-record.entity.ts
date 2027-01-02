import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type ApplicationError,
} from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { HealthRecordTypeValue } from "@open-base/core/safety/health/domain/values/health-record-type.value"
import type { HealthRecordValue } from "@open-base/core/safety/health/domain/values/health-record.value"
import { HealthRetentionValue } from "@open-base/core/safety/health/domain/values/health-retention.value"

type Details = HealthRecordValue["details"]

/** 医師の意見と就業上の措置を持つ種類。 */
type FollowedDetails = Extract<Details, { type: "checkup" | "interview" }>

/** 結果を証明する書面を出して受けた健康診断の種類。意見を聴く期限は書面を出した日から数える。 */
const SUBMITTED_CHECKUP_KINDS: ReadonlyArray<Extract<Details, { type: "checkup" }>["kind"]> = [
  "submitted",
  "self_initiated",
]

/** 労働者の申出で行う面接指導の根拠。申出の日を求める。 */
const REQUESTED_INTERVIEW_BASES: ReadonlyArray<Extract<Details, { type: "interview" }>["basis"]> = [
  "long_hours",
  "stress",
]

/** 労働時間の状況の参照を求める根拠。高度プロフェッショナル制度は健康管理時間で、勤務の記録を参照しない。 */
const WORKING_TIME_INTERVIEW_BASES: ReadonlyArray<
  Extract<Details, { type: "interview" }>["basis"]
> = ["long_hours", "research_development"]

/** 版を記録する日と人、指す実施の記録があるか。 */
type RecordContext = Readonly<{ today: string; decidedByHuman: boolean; roundExists: boolean }>

type Props = Readonly<{
  id: string
  baseRevision: number
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
  details: Details
}>

/**
 * 健康の記録の版。担当者の人の本人だけが記録する。種類と、誰の何の記録かは最初の版から変えず、二つ目からの版は理由を
 * 持つ。取り消した記録には版を足さない。日付は会社の今日より後にせず、版を記録した日は今日にする。医師の意見と就業上の
 * 措置は、医師と事業者が決めたことを写すだけで、基盤は区分も要否も判定しない。ストレスチェックの個人の結果は本人の
 * 同意の記録があり、同意が受け取った日より前のときだけ記録する。
 */
export class HealthRecordEntity {
  readonly id
  readonly baseRevision
  readonly recordedOn
  readonly status
  readonly reason
  readonly details

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    this.details = props.details
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: HealthRecordValue): HealthRecordEntity {
    return new HealthRecordEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      recordedOn: command.recorded_on,
      status: command.status,
      reason: command.reason,
      details: command.details,
    })
  }

  /** 最初の版を記録する。 */
  static open(
    command: HealthRecordValue,
    context: RecordContext,
  ): HealthRecordEntity | ApplicationError {
    return HealthRecordEntity.advance(null, command, context)
  }

  /** この版の次の版を記録する。 */
  change(
    command: HealthRecordValue,
    context: RecordContext,
  ): HealthRecordEntity | ApplicationError {
    return HealthRecordEntity.advance(this, command, context)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** この記録を受け持つ範囲。 */
  get scope() {
    return new HealthRecordTypeValue({ value: this.details.type }).scope
  }

  /** 記録の従業員。実施の記録は従業員を持たず、null。 */
  get subjectEmployeeId() {
    return this.details.type === "stress_check_round" ? null : this.details.employee_id
  }

  /**
   * 健康診断の結果について医師の意見を聴く日の目安（安衛則51条の2）。健康診断を行った日から3か月、66条5項ただし書の
   * 書面は出した日から3か月、66条の2の自ら受けた結果は出した日から2か月。月末の日は翌月にずれることがあり、示すだけで
   * 遅れを判定しない。健康診断でないか、書面を出した日が無ければ null。
   */
  get opinionDueOn() {
    if (this.details.type !== "checkup") {
      return null
    }

    const from = SUBMITTED_CHECKUP_KINDS.includes(this.details.kind)
      ? this.details.submitted_on
      : this.details.examined_on

    if (from === null) {
      return null
    }

    const value = new Date(`${from}T00:00:00Z`)

    value.setUTCMonth(value.getUTCMonth() + (this.details.kind === "self_initiated" ? 2 : 3))

    return value.toISOString().slice(0, 10)
  }

  /** この版が最後の版のときに、記録を保存する最後の日。期間の定めが無ければ null。 */
  get retainUntil() {
    return new HealthRetentionValue({
      type: this.details.type,
      last_recorded_on: this.recordedOn,
    }).retainUntil
  }

  /** 原本の添付。結果、医師の意見、集団分析、同意の書類。 */
  get documents() {
    switch (this.details.type) {
      case "checkup":
      case "interview":
        return [this.details.result, this.details.opinion?.document]
      case "stress_check_round":
        return [this.details.group_analysis]
      case "stress_check_result":
        return [this.details.consent.evidence, this.details.result]
    }
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: HealthRecordValue) {
    return sameJson(this, HealthRecordEntity.from(command))
  }

  private static advance(
    previous: HealthRecordEntity | null,
    command: HealthRecordValue,
    context: RecordContext,
  ): HealthRecordEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("health_human_handler_required")
    }

    if (!previous && (command.status !== "recorded" || command.reason !== null)) {
      return new ConflictError("health_record_first_revision_invalid")
    }

    if (previous && command.reason === null) {
      return new ConflictError("health_record_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("health_record_voided")
    }

    const record = HealthRecordEntity.from(command)

    if (previous && JSON.stringify(previous.fixed) !== JSON.stringify(record.fixed)) {
      return new ConflictError("health_record_content_fixed")
    }

    if (record.recordedOn !== context.today) {
      return new ConflictError("health_record_date_invalid")
    }

    if (record.dates.some((day) => day > context.today)) {
      return new ConflictError("health_record_in_future")
    }

    return record.checkDetails(context.roundExists) ?? record
  }

  /** 最初の版から変えない項目。種類と、誰の何の記録かを決める項目。 */
  private get fixed() {
    switch (this.details.type) {
      case "checkup":
        return [
          this.details.type,
          this.details.employee_id,
          this.details.kind,
          this.details.examined_on,
        ]
      case "interview":
        return [this.details.type, this.details.employee_id, this.details.basis]
      case "stress_check_round":
        return [this.details.type]
      case "stress_check_result":
        return [this.details.type, this.details.round_id, this.details.employee_id]
    }
  }

  /** 記録の中の日付。どれも会社の今日より後にしない。 */
  private get dates(): string[] {
    switch (this.details.type) {
      case "checkup":
        return [
          this.details.examined_on,
          this.details.submitted_on,
          this.details.result_notified_on,
          this.details.opinion?.heard_on,
          this.details.measure?.decided_on,
        ].flatMap((day) => day ?? [])
      case "interview":
        return [
          this.details.conducted_on,
          this.details.requested_on,
          this.details.working_time_notified_on,
          this.details.working_time?.period_to,
          this.details.opinion?.heard_on,
          this.details.measure?.decided_on,
        ].flatMap((day) => day ?? [])
      case "stress_check_round":
        return [this.details.conducted_to, this.details.authority_report?.submitted_on].flatMap(
          (day) => day ?? [],
        )
      case "stress_check_result":
        return [this.details.consent.obtained_on, this.details.received_on]
    }
  }

  /** 種類ごとの項目の組み合わせと日付の順序を確かめる。 */
  private checkDetails(roundExists: boolean): ApplicationError | null {
    switch (this.details.type) {
      case "checkup":
        return this.checkCheckup(this.details)
      case "interview":
        return this.checkInterview(this.details)
      case "stress_check_round":
        return this.details.authority_report &&
          this.details.authority_report.submitted_on < this.details.conducted_from
          ? new ConflictError("health_record_date_invalid")
          : null
      case "stress_check_result":
        if (!roundExists) {
          return new NotFoundError("stress_check_round_not_found")
        }

        if (this.details.consent.obtained_on > this.details.received_on) {
          return new ConflictError("stress_check_consent_after_receipt")
        }

        if (this.status === "voided") {
          return null
        }

        return this.checkSequence(this.details)
    }
  }

  private checkSequence(result: Extract<Details, { type: "stress_check_result" }>) {
    const times = result.stress_timeline

    if (
      !times ||
      times.obtained_at.slice(0, 10) !== result.consent.obtained_on ||
      times.received_at.slice(0, 10) !== result.received_on ||
      !(
        Date.parse(times.conducted_at) <= Date.parse(times.result_notified_at) &&
        Date.parse(times.result_notified_at) < Date.parse(times.obtained_at) &&
        Date.parse(times.obtained_at) < Date.parse(times.received_at)
      )
    ) {
      return new ConflictError("stress_check_sequence_invalid")
    }

    return null
  }

  private checkCheckup(checkup: Extract<Details, { type: "checkup" }>): ApplicationError | null {
    if (SUBMITTED_CHECKUP_KINDS.includes(checkup.kind) !== (checkup.submitted_on !== null)) {
      return new ConflictError("health_checkup_submission_invalid")
    }

    if (checkup.submitted_on !== null && checkup.submitted_on < checkup.examined_on) {
      return new ConflictError("health_record_date_invalid")
    }

    if (
      checkup.result_notified_on &&
      checkup.result_notified_on < (checkup.submitted_on ?? checkup.examined_on)
    ) {
      return new ConflictError("health_record_date_invalid")
    }

    return this.checkFollowUp(checkup.examined_on, checkup)
  }

  private checkInterview(
    interview: Extract<Details, { type: "interview" }>,
  ): ApplicationError | null {
    if (REQUESTED_INTERVIEW_BASES.includes(interview.basis) && interview.requested_on === null) {
      return new ConflictError("health_interview_request_required")
    }

    if (interview.requested_on !== null && interview.requested_on > interview.conducted_on) {
      return new ConflictError("health_record_date_invalid")
    }

    if (WORKING_TIME_INTERVIEW_BASES.includes(interview.basis) && interview.working_time === null) {
      return new ConflictError("health_working_time_required")
    }

    if (
      this.status === "recorded" &&
      interview.working_time &&
      interview.working_time.record_revisions?.length !== interview.working_time.record_ids.length
    ) {
      return new ConflictError("working_time_revision_required")
    }

    if (interview.working_time && interview.working_time.period_to > interview.conducted_on) {
      return new ConflictError("health_record_date_invalid")
    }

    if (interview.working_time_notified_on) {
      if (!WORKING_TIME_INTERVIEW_BASES.includes(interview.basis) || !interview.working_time) {
        return new ConflictError("health_working_time_required")
      }

      if (interview.working_time_notified_on < interview.working_time.period_to) {
        return new ConflictError("health_record_date_invalid")
      }
    }

    return this.checkFollowUp(interview.conducted_on, interview)
  }

  /** 意見は実施の後に聴き、措置は意見を聴いた後に決める。措置は意見なしには記録しない。 */
  private checkFollowUp(
    startedOn: string,
    followed: Pick<FollowedDetails, "opinion" | "measure">,
  ): ApplicationError | null {
    if (followed.measure && !followed.opinion) {
      return new ConflictError("health_measure_without_opinion")
    }

    if (followed.opinion && followed.opinion.heard_on < startedOn) {
      return new ConflictError("health_record_date_invalid")
    }

    if (
      followed.measure &&
      followed.opinion &&
      followed.measure.decided_on < followed.opinion.heard_on
    ) {
      return new ConflictError("health_record_date_invalid")
    }

    return null
  }
}
