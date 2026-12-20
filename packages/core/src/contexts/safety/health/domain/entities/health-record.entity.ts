import {
  healthRecordSchema,
  REQUESTED_INTERVIEW_BASES,
  SUBMITTED_CHECKUP_KINDS,
  WORKING_TIME_INTERVIEW_BASES,
  type HealthMeasure,
  type HealthOpinion,
  type HealthRecord,
} from "@open-base/core/safety/health/domain/health-command"

export type HealthRecordFailure =
  | "health_human_handler_required"
  | "health_record_first_revision_invalid"
  | "health_record_reason_required"
  | "health_record_voided"
  | "health_record_content_fixed"
  | "health_record_in_future"
  | "health_record_date_invalid"
  | "health_checkup_submission_invalid"
  | "health_measure_without_opinion"
  | "health_interview_request_required"
  | "health_working_time_required"
  | "stress_check_round_not_found"
  | "stress_check_consent_after_receipt"

/** 書き込みの前に読む、記録の最新の版。 */
export type HealthRecordState = Readonly<{ record: HealthRecord; revision: number }>

/** 最初の版から変えない項目。種類と、誰の何の記録かを決める項目。 */
function fixedOf(record: HealthRecord) {
  switch (record.type) {
    case "checkup":
      return [record.type, record.employee_id, record.kind, record.examined_on]
    case "interview":
      return [record.type, record.employee_id, record.basis]
    case "stress_check_round":
      return [record.type]
    case "stress_check_result":
      return [record.type, record.round_id, record.employee_id]
  }
}

/** 記録の中の日付。どれも会社の今日より後にしない。 */
function datesOf(record: HealthRecord): string[] {
  const follow = (opinion: HealthOpinion | null, measure: HealthMeasure | null) => [
    ...(opinion ? [opinion.heard_on] : []),
    ...(measure ? [measure.decided_on] : []),
  ]
  switch (record.type) {
    case "checkup":
      return [
        record.examined_on,
        ...(record.submitted_on ? [record.submitted_on] : []),
        ...follow(record.opinion, record.measure),
      ]
    case "interview":
      return [
        record.conducted_on,
        ...(record.requested_on ? [record.requested_on] : []),
        ...(record.working_time ? [record.working_time.period_to] : []),
        ...follow(record.opinion, record.measure),
      ]
    case "stress_check_round":
      return [
        record.conducted_to,
        ...(record.authority_report ? [record.authority_report.submitted_on] : []),
      ]
    case "stress_check_result":
      return [record.consent.obtained_on, record.received_on]
  }
}

/** 意見は実施の後に聴き、措置は意見を聴いた後に決める。措置は意見なしには記録しない。 */
function checkFollowUp(
  startedOn: string,
  opinion: HealthOpinion | null,
  measure: HealthMeasure | null,
): HealthRecordFailure | null {
  if (measure && !opinion) return "health_measure_without_opinion"
  if (opinion && opinion.heard_on < startedOn) return "health_record_date_invalid"
  if (measure && opinion && measure.decided_on < opinion.heard_on)
    return "health_record_date_invalid"
  return null
}

function checkType(
  record: HealthRecord,
  context: Readonly<{ roundExists: boolean }>,
): HealthRecordFailure | null {
  switch (record.type) {
    case "checkup": {
      const submitted = SUBMITTED_CHECKUP_KINDS.includes(record.kind)
      if (submitted !== (record.submitted_on !== null)) return "health_checkup_submission_invalid"
      if (record.submitted_on !== null && record.submitted_on < record.examined_on)
        return "health_record_date_invalid"
      return checkFollowUp(record.examined_on, record.opinion, record.measure)
    }
    case "interview": {
      if (REQUESTED_INTERVIEW_BASES.includes(record.basis) && record.requested_on === null)
        return "health_interview_request_required"
      if (record.requested_on !== null && record.requested_on > record.conducted_on)
        return "health_record_date_invalid"
      if (WORKING_TIME_INTERVIEW_BASES.includes(record.basis) && record.working_time === null)
        return "health_working_time_required"
      if (record.working_time && record.working_time.period_to > record.conducted_on)
        return "health_record_date_invalid"
      return checkFollowUp(record.conducted_on, record.opinion, record.measure)
    }
    case "stress_check_round":
      if (record.authority_report && record.authority_report.submitted_on < record.conducted_from)
        return "health_record_date_invalid"
      return null
    case "stress_check_result":
      if (!context.roundExists) return "stress_check_round_not_found"
      if (record.consent.obtained_on > record.received_on)
        return "stress_check_consent_after_receipt"
      return null
  }
}

/**
 * 健康の記録の版。担当者の人の本人だけが記録する。種類と、誰の何の記録かは最初の版から変えず、二つ目からの版は理由を
 * 持つ。取り消した記録には版を足さない。日付は会社の今日より後にせず、版を記録した日は今日にする。医師の意見と就業上の
 * 措置は、医師と事業者が決めたことを写すだけで、基盤は区分も要否も判定しない。ストレスチェックの個人の結果は本人の
 * 同意の記録があり、同意が受け取った日より前のときだけ記録する。
 */
export class HealthRecordEntity {
  private constructor(readonly snapshot: Readonly<HealthRecord>) {
    Object.freeze(this)
  }

  static change(
    current: HealthRecordState | null,
    input: HealthRecord,
    context: Readonly<{ today: string; decidedByHuman: boolean; roundExists: boolean }>,
  ): HealthRecordEntity | HealthRecordFailure {
    const next = Object.freeze(healthRecordSchema.parse(input))
    if (!context.decidedByHuman) return "health_human_handler_required"
    const previous = current?.record ?? null
    if (!previous && (next.status !== "recorded" || next.reason !== null))
      return "health_record_first_revision_invalid"
    if (previous && next.reason === null) return "health_record_reason_required"
    if (previous?.status === "voided") return "health_record_voided"
    if (previous && JSON.stringify(fixedOf(previous)) !== JSON.stringify(fixedOf(next)))
      return "health_record_content_fixed"
    if (next.recorded_on !== context.today) return "health_record_date_invalid"
    if (datesOf(next).some((day) => day > context.today)) return "health_record_in_future"
    const failure = checkType(next, context)
    if (failure) return failure
    return new HealthRecordEntity(next)
  }
}
