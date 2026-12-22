import { HealthRetention } from "@open-base/core/safety/health/lib/retention/health-retention"
import { z } from "zod"
import { healthFieldsRules } from "@open-base/core/safety/health/lib/health-fields-rules"
import { type HealthScope } from "@open-base/core/safety/health/lib/health-designation-rules"
import { healthOpinionRules } from "@open-base/core/safety/health/lib/health-opinion-rules"
import { healthInterviewRules } from "@open-base/core/safety/health/lib/health-interview-rules"

export type HealthRecord = z.infer<typeof schema>

export type HealthRecordType = HealthRecord["type"]

export type HealthCheckup = z.infer<typeof healthCheckupSchema>

export type HealthInterview = z.infer<typeof healthInterviewSchema>

export type StressCheckRound = z.infer<typeof stressCheckRoundSchema>

export type StressCheckResult = z.infer<typeof stressCheckResultSchema>

const recordBase = {
  id: healthFieldsRules.id,
  expected_revision: healthFieldsRules.revision,
  /** 版を記録した会社の暦日。サーバーが今日を入れる。保存の期限はこの日から数える。 */
  recorded_on: healthFieldsRules.date,
  /** 取り消した記録は `voided` の版で残し、それより後の版を足さない。 */
  status: z.enum(["recorded", "voided"]),
  /** 二つ目からの版の理由。 */
  reason: healthFieldsRules.text(1000).nullable(),
}

/** 健康診断の結果の記録（66条の3、安衛則51条の健康診断個人票）。 */
const healthCheckupSchema = z.strictObject({
  type: z.literal("checkup"),
  ...recordBase,
  employee_id: healthFieldsRules.id,
  kind: z.enum(HealthRetention.HEALTH_CHECKUP_KINDS),
  examined_on: healthFieldsRules.date,
  /** 結果を証明する書面を事業者に出した日。出して受けた種類だけが持つ。 */
  submitted_on: healthFieldsRules.date.nullable(),
  result: healthFieldsRules.healthDocumentSchema,
  /** 医師が異常の所見があると診断したか。医師の診断を写すだけで、基盤は所見を判定しない。 */
  abnormal_finding: z.boolean(),
  opinion: healthOpinionRules.schema.nullable(),
  measure: healthOpinionRules.healthMeasureSchema.nullable(),
})

/** 面接指導の結果の記録（66条の8第3項、66条の10第4項、安衛則52条の6、52条の18）。 */
const healthInterviewSchema = z.strictObject({
  type: z.literal("interview"),
  ...recordBase,
  employee_id: healthFieldsRules.id,
  basis: z.enum(healthInterviewRules.HEALTH_INTERVIEW_BASES),
  requested_on: healthFieldsRules.date.nullable(),
  conducted_on: healthFieldsRules.date,
  working_time: healthInterviewRules.healthWorkingTimeSchema.nullable(),
  result: healthFieldsRules.healthDocumentSchema,
  opinion: healthOpinionRules.schema.nullable(),
  measure: healthOpinionRules.healthMeasureSchema.nullable(),
})

/**
 * ストレスチェックを実施した記録。個人の結果を持たない。集団の分析と、労働基準監督署長への報告（安衛則52条の21）を
 * 出した日と参照を持てる。
 */
const stressCheckRoundSchema = z
  .strictObject({
    type: z.literal("stress_check_round"),
    ...recordBase,
    conducted_from: healthFieldsRules.date,
    conducted_to: healthFieldsRules.date,
    implementer: z.enum(healthInterviewRules.STRESS_CHECK_IMPLEMENTERS),
    group_analysis: healthFieldsRules.healthDocumentSchema.nullable(),
    authority_report: z
      .strictObject({
        submitted_on: healthFieldsRules.date,
        reference: healthFieldsRules.text(200),
      })
      .nullable(),
  })
  .refine((value) => value.conducted_from <= value.conducted_to, {
    message: "period reversed",
    path: ["conducted_to"],
  })

/**
 * 本人の同意を得て受け取った、ストレスチェックの個人の結果（66条の10第2項、安衛則52条の13）。同意の記録が無ければ
 * 記録できない。既定では事業者の側は個人の結果を持たない。
 */
const stressCheckResultSchema = z.strictObject({
  type: z.literal("stress_check_result"),
  ...recordBase,
  round_id: healthFieldsRules.id,
  employee_id: healthFieldsRules.id,
  consent: z.strictObject({
    obtained_on: healthFieldsRules.date,
    method: z.enum(healthInterviewRules.STRESS_CHECK_CONSENT_METHODS),
    evidence: healthFieldsRules.healthDocumentSchema,
  }),
  received_on: healthFieldsRules.date,
  result: healthFieldsRules.healthDocumentSchema,
})

/** 健康の記録の版。種類は最初の版から変えない。 */
const schema = z.union([
  healthCheckupSchema,
  healthInterviewSchema,
  stressCheckRoundSchema,
  stressCheckResultSchema,
])

/** 記録の種類ごとの、受け持つ範囲。 */
const HEALTH_RECORD_SCOPES: Readonly<Record<HealthRecordType, HealthScope>> = {
  checkup: "checkup",
  interview: "interview",
  stress_check_round: "stress_check",
  stress_check_result: "stress_check",
}
export const healthRecordRules = Object.freeze({
  healthCheckupSchema,
  healthInterviewSchema,
  stressCheckRoundSchema,
  stressCheckResultSchema,
  schema,
  HEALTH_RECORD_SCOPES,
})
