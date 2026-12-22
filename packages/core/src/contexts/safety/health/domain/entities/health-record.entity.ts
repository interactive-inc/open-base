import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type ApplicationError,
} from "@open-base/core/lib/errors"
import {
  healthRecordRules,
  type HealthRecord,
} from "@open-base/core/safety/health/lib/health-record-rules"
import { healthInterviewRules } from "@open-base/core/safety/health/lib/health-interview-rules"
import {
  type HealthMeasure,
  type HealthOpinion,
} from "@open-base/core/safety/health/lib/health-opinion-rules"
import { HealthRetention } from "@open-base/core/safety/health/lib/retention/health-retention"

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
): ApplicationError | null {
  if (measure && !opinion) {
    return new ConflictError("health_measure_without_opinion")
  }
  if (opinion && opinion.heard_on < startedOn) {
    return new ConflictError("health_record_date_invalid")
  }
  if (measure && opinion && measure.decided_on < opinion.heard_on) {
    return new ConflictError("health_record_date_invalid")
  }
  return null
}

function checkType(
  record: HealthRecord,
  context: Readonly<{ roundExists: boolean }>,
): ApplicationError | null {
  switch (record.type) {
    case "checkup": {
      const submitted = HealthRetention.SUBMITTED_CHECKUP_KINDS.includes(record.kind)
      if (submitted !== (record.submitted_on !== null)) {
        return new ConflictError("health_checkup_submission_invalid")
      }
      if (record.submitted_on !== null && record.submitted_on < record.examined_on) {
        return new ConflictError("health_record_date_invalid")
      }
      return checkFollowUp(record.examined_on, record.opinion, record.measure)
    }
    case "interview": {
      if (
        healthInterviewRules.REQUESTED_INTERVIEW_BASES.includes(record.basis) &&
        record.requested_on === null
      ) {
        return new ConflictError("health_interview_request_required")
      }
      if (record.requested_on !== null && record.requested_on > record.conducted_on) {
        return new ConflictError("health_record_date_invalid")
      }
      if (
        healthInterviewRules.WORKING_TIME_INTERVIEW_BASES.includes(record.basis) &&
        record.working_time === null
      ) {
        return new ConflictError("health_working_time_required")
      }
      if (record.working_time && record.working_time.period_to > record.conducted_on) {
        return new ConflictError("health_record_date_invalid")
      }
      return checkFollowUp(record.conducted_on, record.opinion, record.measure)
    }
    case "stress_check_round":
      if (record.authority_report && record.authority_report.submitted_on < record.conducted_from) {
        return new ConflictError("health_record_date_invalid")
      }
      return null
    case "stress_check_result":
      if (!context.roundExists) {
        return new NotFoundError("stress_check_round_not_found")
      }
      if (record.consent.obtained_on > record.received_on) {
        return new ConflictError("stress_check_consent_after_receipt")
      }
      return null
  }
}
type HealthRecordGroupAnalysis = { attachment_id: string; sha256: string } | null | undefined
type HealthRecordAuthorityReport = { submitted_on: string; reference: string } | null | undefined
type HealthRecordKind =
  | "hiring"
  | "periodic"
  | "specific_work"
  | "special"
  | "dental"
  | "instructed"
  | "submitted"
  | "self_initiated"
  | undefined
type HealthRecordResult = { attachment_id: string; sha256: string } | undefined
type HealthRecordOpinion =
  | {
      heard_on: string
      given_by: "occupational_physician" | "physician" | "dentist"
      category: "normal" | "restricted" | "leave"
      document: { attachment_id: string; sha256: string } | null
    }
  | null
  | undefined
type HealthRecordMeasure =
  | {
      decided_on: string
      measures: (
        | "other"
        | "workplace_change"
        | "task_change"
        | "hours_reduction"
        | "night_work_reduction"
      )[]
      reported_to_committee: boolean
    }
  | null
  | undefined
type HealthRecordWorkingTime =
  | { period_from: string; period_to: string; record_ids: string[] }
  | null
  | undefined
type HealthRecordConsent =
  | {
      obtained_on: string
      method: "written" | "electronic"
      evidence: { attachment_id: string; sha256: string }
    }
  | undefined

type Props = Readonly<{
  conductedFrom: string | undefined
  conductedTo: string | undefined
  implementer: "physician" | "public_health_nurse" | "trained_professional" | undefined
  groupAnalysis: HealthRecordGroupAnalysis
  authorityReport: HealthRecordAuthorityReport
  id: string
  baseRevision: number
  recordedOn: string
  status: "recorded" | "voided"
  reason: string | null
  type: "stress_check_round" | "checkup" | "interview" | "stress_check_result"
  employeeId: string | undefined
  kind: HealthRecordKind
  examinedOn: string | undefined
  submittedOn: string | null | undefined
  result: HealthRecordResult
  abnormalFinding: boolean | undefined
  opinion: HealthRecordOpinion
  measure: HealthRecordMeasure
  basis: "long_hours" | "research_development" | "high_professional" | "stress" | undefined
  requestedOn: string | null | undefined
  conductedOn: string | undefined
  workingTime: HealthRecordWorkingTime
  roundId: string | undefined
  consent: HealthRecordConsent
  receivedOn: string | undefined
}>

/**
 * 健康の記録の版。担当者の人の本人だけが記録する。種類と、誰の何の記録かは最初の版から変えず、二つ目からの版は理由を
 * 持つ。取り消した記録には版を足さない。日付は会社の今日より後にせず、版を記録した日は今日にする。医師の意見と就業上の
 * 措置は、医師と事業者が決めたことを写すだけで、基盤は区分も要否も判定しない。ストレスチェックの個人の結果は本人の
 * 同意の記録があり、同意が受け取った日より前のときだけ記録する。
 */
export class HealthRecordEntity {
  readonly conductedFrom
  readonly conductedTo
  readonly implementer
  readonly groupAnalysis
  readonly authorityReport
  readonly id
  readonly baseRevision
  readonly recordedOn
  readonly status
  readonly reason
  readonly type
  readonly employeeId
  readonly kind
  readonly examinedOn
  readonly submittedOn
  readonly result
  readonly abnormalFinding
  readonly opinion
  readonly measure
  readonly basis
  readonly requestedOn
  readonly conductedOn
  readonly workingTime
  readonly roundId
  readonly consent
  readonly receivedOn

  private constructor(props: Props) {
    this.conductedFrom = props.conductedFrom
    this.conductedTo = props.conductedTo
    this.implementer = props.implementer
    this.groupAnalysis = props.groupAnalysis
    this.authorityReport = props.authorityReport
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.recordedOn = props.recordedOn
    this.status = props.status
    this.reason = props.reason
    this.type = props.type
    this.employeeId = props.employeeId
    this.kind = props.kind
    this.examinedOn = props.examinedOn
    this.submittedOn = props.submittedOn
    this.result = props.result
    this.abnormalFinding = props.abnormalFinding
    this.opinion = props.opinion
    this.measure = props.measure
    this.basis = props.basis
    this.requestedOn = props.requestedOn
    this.conductedOn = props.conductedOn
    this.workingTime = props.workingTime
    this.roundId = props.roundId
    this.consent = props.consent
    this.receivedOn = props.receivedOn
    Object.freeze(this)
  }

  static change(
    current: HealthRecordState | null,
    input: HealthRecord,
    context: Readonly<{ today: string; decidedByHuman: boolean; roundExists: boolean }>,
  ): HealthRecordEntity | ApplicationError {
    const next = Object.freeze(healthRecordRules.schema.parse(input))

    if (!context.decidedByHuman) {
      return new ForbiddenError("health_human_handler_required")
    }

    const previous = current?.record ?? null

    if (!previous && (next.status !== "recorded" || next.reason !== null)) {
      return new ConflictError("health_record_first_revision_invalid")
    }

    if (previous && next.reason === null) {
      return new ConflictError("health_record_reason_required")
    }

    if (previous?.status === "voided") {
      return new ConflictError("health_record_voided")
    }

    if (previous && JSON.stringify(fixedOf(previous)) !== JSON.stringify(fixedOf(next))) {
      return new ConflictError("health_record_content_fixed")
    }

    if (next.recorded_on !== context.today) {
      return new ConflictError("health_record_date_invalid")
    }

    if (datesOf(next).some((day) => day > context.today)) {
      return new ConflictError("health_record_in_future")
    }

    const failure = checkType(next, context)

    if (failure) {
      return failure
    }

    return new HealthRecordEntity({
      conductedFrom: "conducted_from" in next ? next.conducted_from : undefined,
      conductedTo: "conducted_to" in next ? next.conducted_to : undefined,
      implementer: "implementer" in next ? next.implementer : undefined,
      groupAnalysis: "group_analysis" in next ? next.group_analysis : undefined,
      authorityReport: "authority_report" in next ? next.authority_report : undefined,
      id: next.id,
      baseRevision: next.expected_revision,
      recordedOn: next.recorded_on,
      status: next.status,
      reason: next.reason,
      type: next.type,
      employeeId: "employee_id" in next ? next.employee_id : undefined,
      kind: "kind" in next ? next.kind : undefined,
      examinedOn: "examined_on" in next ? next.examined_on : undefined,
      submittedOn: "submitted_on" in next ? next.submitted_on : undefined,
      result: "result" in next ? next.result : undefined,
      abnormalFinding: "abnormal_finding" in next ? next.abnormal_finding : undefined,
      opinion: "opinion" in next ? next.opinion : undefined,
      measure: "measure" in next ? next.measure : undefined,
      basis: "basis" in next ? next.basis : undefined,
      requestedOn: "requested_on" in next ? next.requested_on : undefined,
      conductedOn: "conducted_on" in next ? next.conducted_on : undefined,
      workingTime: "working_time" in next ? next.working_time : undefined,
      roundId: "round_id" in next ? next.round_id : undefined,
      consent: "consent" in next ? next.consent : undefined,
      receivedOn: "received_on" in next ? next.received_on : undefined,
    })
  }
}
