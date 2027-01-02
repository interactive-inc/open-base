import { ApplicationError } from "@open-base/core/lib/errors"
import { HealthRecordValue } from "@open-base/core/safety/health/domain/values/health-record.value"
import { HealthDesignationValue } from "@open-base/core/safety/health/domain/values/health-designation.value"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"

type HealthRecord = ConstructorParameters<typeof HealthRecordValue>[0]

type HealthCheckup = Extract<HealthRecord, { type: "checkup" }>
type HealthInterview = Extract<HealthRecord, { type: "interview" }>
type StressCheckRound = Extract<HealthRecord, { type: "stress_check_round" }>
type StressCheckResult = Extract<HealthRecord, { type: "stress_check_result" }>

export const today = "2027-04-10"
export const designee = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
export const proposer = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
export const worker = "abababab-abab-4bab-8bab-abababababab"
export const roundId = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd"

/** 架空の原本。中身は持たず、識別子とハッシュだけ。 */
export const documentOf = (seed: string) => ({
  attachment_id: `${seed.repeat(8)}-${seed.repeat(4)}-4${seed.repeat(3)}-8${seed.repeat(3)}-${seed.repeat(12)}`,
  sha256: seed.repeat(64),
})

export function designationOf(
  patch: Partial<HealthDesignationValue> = {},
): Readonly<HealthDesignationValue> {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    expected_revision: 0,
    employee_id: designee,
    role: "occupational_physician",
    scopes: ["checkup", "interview"],
    status: "proposed",
    acknowledged_on: null,
    change: { type: "proposed" },
    reason: "Invented designation for a test.",
    ...patch,
  }
}

/** 保存して読み戻した指定の版。 */
export const savedDesignationOf = (fields: HealthDesignationValue) =>
  HealthDesignationEntity.from(new HealthDesignationValue(fields))

/** 保存して読み戻した記録の版。 */
export const savedRecordOf = (fields: HealthRecord) =>
  HealthRecordEntity.from(new HealthRecordValue(fields))

export function designationStateOf(fields: HealthDesignationValue) {
  const designation = savedDesignationOf(fields)

  return {
    designation,
    revision: designation.revision,
    recordedAt: "2027-04-01T00:00:00.000Z",
    actorAccountId: proposer,
  }
}

/** 本文を承認した申請。承認したのは案を書いた人と別の人。 */
export function submissionOf(body: Record<string, string | number>, number = 7) {
  const approver = crypto.randomUUID()
  return {
    proposal: {
      number,
      status: "approved",
      lastTaskOutcome: "approved",
      createdByAccountId: proposer,
      createdAt: new Date("2027-04-02T00:00:00Z"),
      procedureKey: "health_review",
      procedureRevision: 1,
      bodyJson: JSON.stringify(body),
      lastTaskKey: "review",
      lastTaskRound: 1,
    } as unknown as SystemProposalView,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: approver,
        representedAccountId: approver,
      },
    ],
  }
}

/** `submissionOf` の申請を、業務の版へ使える承認として確かめる。 */
export function approvalOf(body: Record<string, string | number>, number = 7) {
  const approval = ApprovedSubmission.verify({
    submission: submissionOf(body, number),
    procedure: "health_review@1",
    author: proposer,
    submittedAt: "2027-04-01T00:00:00.000Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}

/** 定期の健康診断の記録。所見と意見は区分だけで、結果は架空の原本。 */
export function checkupOf(patch: Partial<HealthCheckup> = {}): HealthCheckup {
  return {
    type: "checkup",
    id: "c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1",
    expected_revision: 0,
    recorded_on: today,
    status: "recorded",
    reason: null,
    employee_id: worker,
    kind: "periodic",
    examined_on: "2027-03-01",
    submitted_on: null,
    result: documentOf("a"),
    abnormal_finding: true,
    opinion: null,
    measure: null,
    ...patch,
  }
}

export function interviewOf(patch: Partial<HealthInterview> = {}): HealthInterview {
  return {
    type: "interview",
    id: "c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2",
    expected_revision: 0,
    recorded_on: today,
    status: "recorded",
    reason: null,
    employee_id: worker,
    basis: "long_hours",
    requested_on: "2027-04-02",
    conducted_on: "2027-04-05",
    working_time: {
      period_from: "2027-03-01",
      period_to: "2027-03-31",
      record_revisions: [1],
      record_ids: ["f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1"],
    },
    result: documentOf("b"),
    opinion: null,
    measure: null,
    ...patch,
  }
}

export function roundOf(patch: Partial<StressCheckRound> = {}): StressCheckRound {
  return {
    type: "stress_check_round",
    id: roundId,
    expected_revision: 0,
    recorded_on: today,
    status: "recorded",
    reason: null,
    conducted_from: "2027-02-01",
    conducted_to: "2027-02-28",
    implementer: "public_health_nurse",
    group_analysis: null,
    authority_report: null,
    ...patch,
  }
}

export function resultOf(patch: Partial<StressCheckResult> = {}): StressCheckResult {
  return {
    type: "stress_check_result",
    id: "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3",
    expected_revision: 0,
    recorded_on: today,
    status: "recorded",
    reason: null,
    round_id: roundId,
    employee_id: worker,
    consent: { obtained_on: "2027-03-05", method: "electronic", evidence: documentOf("c") },
    received_on: "2027-03-06",
    stress_timeline: {
      conducted_at: "2027-02-05T11:00:00.000+09:00",
      result_notified_at: "2027-03-05T09:00:00.000+09:00",
      obtained_at: "2027-03-05T11:00:00.000+09:00",
      received_at: "2027-03-06T11:00:00.000+09:00",
    },
    result: documentOf("d"),
    ...patch,
  }
}
