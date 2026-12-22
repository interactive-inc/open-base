import { z } from "zod"
import { healthFieldsRules } from "@open-base/core/safety/health/lib/health-fields-rules"

export type HealthInterviewBasis = (typeof HEALTH_INTERVIEW_BASES)[number]

/**
 * 面接指導の根拠。長時間の労働（66条の8）、研究開発の業務（66条の8の2）、高度プロフェッショナル制度（66条の8の4）、
 * ストレスチェックの後の申出（66条の10第3項）。
 */
const HEALTH_INTERVIEW_BASES = [
  "long_hours",
  "research_development",
  "high_professional",
  "stress",
] as const

/** 労働者の申出で行う根拠。申出の日を求める。 */
const REQUESTED_INTERVIEW_BASES: ReadonlyArray<HealthInterviewBasis> = ["long_hours", "stress"]

/** 労働時間の状況の参照を求める根拠。高度プロフェッショナル制度は健康管理時間で、勤務の記録を参照しない。 */
const WORKING_TIME_INTERVIEW_BASES: ReadonlyArray<HealthInterviewBasis> = [
  "long_hours",
  "research_development",
]

/**
 * 面接指導の判断に使った労働時間の状況（66条の8の3）。勤務の記録の識別子だけを持ち、勤務の業務を読まず、時間を写さない。
 * 識別子が勤務の記録を指すかは合成側が勤務の公開操作で確かめる。
 */
const healthWorkingTimeSchema = z
  .strictObject({
    period_from: healthFieldsRules.date,
    period_to: healthFieldsRules.date,
    record_ids: healthFieldsRules.distinct(healthFieldsRules.id, 62).min(1),
  })
  .refine((value) => value.period_from <= value.period_to, {
    message: "period reversed",
    path: ["period_to"],
  })

/** ストレスチェックを行った人の区分（安衛則52条の10）。医師、保健師、研修を修了した歯科医師・看護師・精神保健福祉士・公認心理師。 */
const STRESS_CHECK_IMPLEMENTERS = [
  "physician",
  "public_health_nurse",
  "trained_professional",
] as const

/** 本人の同意を得た方法（安衛則52条の13第1項）。書面か電磁的記録。 */
const STRESS_CHECK_CONSENT_METHODS = ["written", "electronic"] as const
export const healthInterviewRules = Object.freeze({
  HEALTH_INTERVIEW_BASES,
  REQUESTED_INTERVIEW_BASES,
  WORKING_TIME_INTERVIEW_BASES,
  healthWorkingTimeSchema,
  STRESS_CHECK_IMPLEMENTERS,
  STRESS_CHECK_CONSENT_METHODS,
})
