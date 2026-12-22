import { z } from "zod"
import { healthFieldsRules } from "@open-base/core/safety/health/lib/health-fields-rules"

export type HealthOpinion = z.infer<typeof schema>

export type HealthMeasure = z.infer<typeof healthMeasureSchema>

/**
 * 医師の意見の区分。通常の勤務でよい、就業を制限する、休業する。医師が述べた区分をそのまま残し、基盤は区分を
 * 判定しない。意見の文は原本にだけ持つ。
 */
const HEALTH_OPINION_CATEGORIES = ["normal", "restricted", "leave"] as const

/** 意見を述べた人。産業医、その他の医師、歯科医師。 */
const HEALTH_OPINION_GIVERS = ["occupational_physician", "physician", "dentist"] as const

/** 医師の意見を聴いた記録（66条の4、66条の8第4項、66条の10第5項）。 */
const schema = z.strictObject({
  heard_on: healthFieldsRules.date,
  given_by: z.enum(HEALTH_OPINION_GIVERS),
  category: z.enum(HEALTH_OPINION_CATEGORIES),
  document: healthFieldsRules.healthDocumentSchema.nullable(),
})

/**
 * 事業者が講じると決めた就業上の措置（66条の5、66条の8第5項、66条の10第6項）。就業場所の変更、作業の転換、労働時間の
 * 短縮、深夜業の回数の減少、その他。講じないと決めたときは空の一覧で残す。決めたのは事業者で、基盤は要否を判定しない。
 */
const HEALTH_MEASURES = [
  "workplace_change",
  "task_change",
  "hours_reduction",
  "night_work_reduction",
  "other",
] as const

const healthMeasureSchema = z.strictObject({
  decided_on: healthFieldsRules.date,
  measures: healthFieldsRules.distinct(z.enum(HEALTH_MEASURES), HEALTH_MEASURES.length),
  reported_to_committee: z.boolean(),
})
export const healthOpinionRules = Object.freeze({
  HEALTH_OPINION_CATEGORIES,
  HEALTH_OPINION_GIVERS,
  schema,
  HEALTH_MEASURES,
  healthMeasureSchema,
})
