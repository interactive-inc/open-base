import { expect, test } from "vitest"
import { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import type { HealthRecord } from "@open-base/core/safety/health/domain/health-command"
import {
  checkupOf,
  documentOf,
  interviewOf,
  resultOf,
  roundOf,
  today,
} from "@open-base/core/safety/health/domain/health.test-support"

const context = { today, decidedByHuman: true, roundExists: true }
const change = (record: HealthRecord, previous: HealthRecord | null = null, patch = {}) =>
  HealthRecordEntity.change(
    previous ? { record: previous, revision: previous.expected_revision + 1 } : null,
    record,
    { ...context, ...patch },
  )
const opinion = {
  heard_on: "2027-04-01",
  given_by: "occupational_physician" as const,
  category: "restricted" as const,
  document: null,
}
const measure = {
  decided_on: "2027-04-03",
  measures: ["hours_reduction" as const],
  reported_to_committee: false,
}

test("どの種類も人の本人だけが記録し、最初の版は理由を持たない", () => {
  for (const record of [checkupOf(), interviewOf(), roundOf(), resultOf()])
    expect(change(record)).toBeInstanceOf(HealthRecordEntity)
  expect(change(checkupOf(), null, { decidedByHuman: false })).toBe("health_human_handler_required")
  expect(change(checkupOf({ reason: "x" }))).toBe("health_record_first_revision_invalid")
  expect(change(checkupOf({ status: "voided" }))).toBe("health_record_first_revision_invalid")
})

test("医師の意見と事業者の措置を版で足し、措置は意見を聴いた後だけ記録する", () => {
  const first = checkupOf()
  const withOpinion = checkupOf({ expected_revision: 1, opinion, reason: "Opinion heard." })
  expect(change(withOpinion, first)).toBeInstanceOf(HealthRecordEntity)
  expect(change(checkupOf({ measure }))).toBe("health_measure_without_opinion")
  expect(
    change(
      checkupOf({
        expected_revision: 2,
        opinion,
        measure: { ...measure, decided_on: "2027-03-30" },
        reason: "Measure decided.",
      }),
      withOpinion,
    ),
  ).toBe("health_record_date_invalid")
  expect(change(checkupOf({ opinion: { ...opinion, heard_on: "2027-02-01" } }))).toBe(
    "health_record_date_invalid",
  )
})

test("誰の何の記録かは変えず、二つ目からの版は理由を持ち、取り消した記録には版を足さない", () => {
  const first = checkupOf()
  expect(change(checkupOf({ expected_revision: 1 }), first)).toBe("health_record_reason_required")
  expect(
    change(checkupOf({ expected_revision: 1, kind: "hiring", reason: "Changed." }), first),
  ).toBe("health_record_content_fixed")
  expect(
    change(
      checkupOf({ expected_revision: 1, employee_id: crypto.randomUUID(), reason: "Changed." }),
      first,
    ),
  ).toBe("health_record_content_fixed")
  const voided = checkupOf({
    expected_revision: 1,
    status: "voided",
    reason: "Entered by mistake.",
  })
  expect(change(voided, first)).toBeInstanceOf(HealthRecordEntity)
  expect(change(checkupOf({ expected_revision: 2, reason: "Again." }), voided)).toBe(
    "health_record_voided",
  )
})

test("日付は今日より後にせず、版を記録した日は今日", () => {
  expect(change(checkupOf({ examined_on: "2027-04-11" }))).toBe("health_record_in_future")
  expect(change(checkupOf({ recorded_on: "2027-04-09" }))).toBe("health_record_date_invalid")
})

test("書面を出して受けた健康診断だけが出した日を持つ", () => {
  expect(change(checkupOf({ kind: "self_initiated" }))).toBe("health_checkup_submission_invalid")
  expect(change(checkupOf({ submitted_on: "2027-03-02" }))).toBe(
    "health_checkup_submission_invalid",
  )
  expect(change(checkupOf({ kind: "self_initiated", submitted_on: "2027-03-02" }))).toBeInstanceOf(
    HealthRecordEntity,
  )
})

test("面接指導は申出による根拠で申出の日を、長時間の労働では勤務の記録の参照を求める", () => {
  expect(change(interviewOf({ requested_on: null }))).toBe("health_interview_request_required")
  expect(change(interviewOf({ working_time: null }))).toBe("health_working_time_required")
  expect(
    change(interviewOf({ basis: "high_professional", requested_on: null, working_time: null })),
  ).toBeInstanceOf(HealthRecordEntity)
  expect(change(interviewOf({ requested_on: "2027-04-06" }))).toBe("health_record_date_invalid")
  expect(
    change(
      interviewOf({
        basis: "stress",
        working_time: null,
        opinion: { ...opinion, heard_on: "2027-04-06" },
        measure: { ...measure, decided_on: "2027-04-07" },
      }),
    ),
  ).toBeInstanceOf(HealthRecordEntity)
})

test("ストレスチェックの個人の結果は同意の記録を必須とし、実施の記録を指し、同意は受け取る前", () => {
  expect(() => change({ ...resultOf(), consent: null } as never)).toThrow()
  expect(change(resultOf(), null, { roundExists: false })).toBe("stress_check_round_not_found")
  expect(change(resultOf({ received_on: "2027-03-04" }))).toBe("stress_check_consent_after_receipt")
})

test("実施の記録は個人の結果を持たない", () => {
  expect(() => change({ ...roundOf(), employee_id: crypto.randomUUID() } as never)).toThrow()
  expect(() => change({ ...roundOf(), result: documentOf("e") } as never)).toThrow()
})
